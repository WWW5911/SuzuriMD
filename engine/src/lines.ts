import type { Token } from 'markdown-it';
import type { Block } from './core/blocks';

/**
 * Which source lines a piece of the page came from, inside a block: a list is one block, a comment is on one item.
 * Nothing is added to the page for this. markdown-it's tokens know their lines; list items, rows, paragraphs and code
 * are matched to their tokens by order, then text to lines by comparing it with the token's (line breaks and spaces
 * aside). Where that doesn't match (raw HTML, a cross-reference…) the text counts as its whole item or block: a wider
 * range, never a wrong one.
 */
interface Chunk { node: Text | Element; start: number; end: number; lines: [number, number] }

const PARTS = 'li, tr, p, h1, h2, h3, h4, h5, h6, blockquote, dt, dd, pre';
const UI = '.code-head, .rv-del, .review-added-mark, .wiki-embed'; // ours, or another note's
const NOT_PARTS = '.markdown-alert-title, .katex-block, .mdv-math-block'; // <p>s without a paragraph token
const ATOM = '.katex-display, .katex, .mdv-math, .footnote-ref'; // drawn, not written: one placeholder each
const PLACEHOLDER = '\uFFFC';

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
const partTag = (t: Token) => (t.type === 'fence' || t.type === 'code_block' ? 'pre' : t.tag);

/** The text of an inline token without white space, and the line of each character; null if its lines don't add up. */
function written(t: Token, line: number): { text: string; lines: number[] } | null {
  let text = '';
  const lines: number[] = [];
  let breaks = 0;
  for (const c of t.children ?? []) {
    if (c.type === 'softbreak' || c.type === 'hardbreak' || c.meta?.softbreak) { breaks++; continue; }
    const s = c.type.startsWith('math') || c.type === 'footnote_ref' ? PLACEHOLDER
      : c.type === 'tag' ? `#${c.content}`
      : c.type === 'text' || c.type === 'text_special' || c.type === 'code_inline' || c.type === 'emoji' ? c.content : '';
    for (const ch of s.replace(/\s/g, '').split('')) { text += ch; lines.push(line + breaks); }
  }
  return breaks === t.content.split('\n').length - 1 ? { text, lines } : null;
}

/** The block's text in document order, each run with the 1-based source lines it came from. `first` = the block's line. */
function chunksOf(el: Element, block: Block, first: number): Chunk[] {
  const base = block.tokens[0]?.map?.[0] ?? 0;
  const span = (map: [number, number]): [number, number] => [first + map[0] - base, first + Math.max(map[0], map[1] - 1) - base];
  const lineCount = block.key.split(/\r\n|\r|\n/).length;
  const whole: [number, number] = [first, first + lineCount - 1];

  // Parts ↔ tokens, by order; a tag whose counts differ isn't used.
  const tokens = new Map<string, Token[]>();
  for (const t of block.tokens) {
    if (t.map && t.nesting >= 0 && !t.hidden) push(tokens, partTag(t), t);
  }
  const partOf = new Map<Element, Token>();
  const elementOf = new Map<Token, Element>();
  const byTag = new Map<string, Element[]>();
  for (const e of el.querySelectorAll(PARTS)) {
    if (e.closest(UI) || e.matches(NOT_PARTS)) continue;
    push(byTag, e.tagName.toLowerCase(), e);
  }
  for (const [tag, list] of byTag) {
    const own = tokens.get(tag);
    if (own?.length === list.length) list.forEach((e, i) => { partOf.set(e, own[i]); elementOf.set(own[i], e); });
  }

  // What each part should read, from the inline tokens directly in it.
  const expected = new Map<Element, { text: string; lines: number[] } | null>();
  const stack: Element[] = [el];
  for (const t of block.tokens) {
    const top = stack[stack.length - 1];
    if (t.nesting === 1) stack.push(elementOf.get(t) ?? top);
    else if (t.nesting === -1) stack.pop();
    else if (t.type === 'inline') {
      const map = t.map ?? partOf.get(top)?.map;
      const w = map ? written(t, span(map)[0]) : null;
      const had = expected.get(top);
      expected.set(top, w && had !== null ? { text: (had?.text ?? '') + w.text, lines: [...(had?.lines ?? []), ...w.lines] } : null);
    }
  }

  // The page's text, by the part it is directly in.
  const pieces: { node: Text | Element; part: Element }[] = [];
  const visit = (n: Node, part: Element): void => {
    if (n.nodeType === 3) return void pieces.push({ node: n as Text, part });
    if (n.nodeType !== 1) return;
    const e = n as Element;
    if (e.matches(UI)) return;
    if (e.matches(ATOM)) return void pieces.push({ node: e, part });
    for (const c of e.childNodes) visit(c, partOf.has(e) ? e : part);
  };
  visit(el, el);

  const at = new Map<Element, number>(); // characters (code: line breaks) read so far, per part
  const ok = new Map<Element, boolean>();
  const read = (n: Text | Element) => (n.nodeType === 3 ? (n as Text).data.replace(/\s/g, '') : PLACEHOLDER);
  const texts = new Map<Element, string[]>();
  for (const p of pieces) push(texts, p.part, read(p.node));
  for (const [part, list] of texts) ok.set(part, list.join('') === expected.get(part)?.text);

  const out: Chunk[] = [];
  for (const { node, part } of pieces) {
    const token = partOf.get(part);
    const all = token?.map ? span(token.map) : whole;
    if (node.nodeType !== 3) {
      const i = at.get(part) ?? 0;
      const line = ok.get(part) ? expected.get(part)!.lines[i] : undefined;
      at.set(part, i + 1);
      out.push({ node, start: 0, end: 0, lines: line === undefined ? all : [line, line] });
      continue;
    }
    const data = (node as Text).data;
    if (token && partTag(token) === 'pre') {
      let from = 0;
      for (const l of data.split(/(?<=\n)/)) {
        const line = all[0] + (token.type === 'fence' ? 1 : 0) + (at.get(part) ?? 0);
        out.push({ node: node as Text, start: from, end: from + l.length, lines: [line, line] });
        from += l.length;
        if (l.endsWith('\n')) at.set(part, (at.get(part) ?? 0) + 1);
      }
      continue;
    }
    if (!ok.get(part)) { out.push({ node: node as Text, start: 0, end: data.length, lines: all }); continue; }
    let start = 0;
    let line = 0;
    let i = at.get(part) ?? 0;
    for (let k = 0; k < data.length; k++) {
      if (/\s/.test(data[k])) continue;
      const l = expected.get(part)!.lines[i++];
      if (line && l !== line) { out.push({ node: node as Text, start, end: k, lines: [line, line] }); start = k; }
      line = l;
    }
    at.set(part, i);
    if (line) out.push({ node: node as Text, start, end: data.length, lines: [line, line] });
  }
  return out;
}

/** The part of a chunk inside `range`, or null if none of its text is. */
function within(range: Range, c: Chunk): [number, number] | null {
  if (c.node.nodeType !== 3) return range.intersectsNode(c.node) ? [0, 0] : null;
  const { node } = c;
  const from = range.startContainer === node ? Math.max(c.start, range.startOffset) : range.comparePoint(node, c.start) === 0 ? c.start : c.end;
  const to = range.endContainer === node ? Math.min(c.end, range.endOffset) : c.end;
  return from < to && range.comparePoint(node, from) === 0 && (node as Text).data.slice(from, to).trim() ? [from, to] : null;
}

/** The 1-based source lines of the text `range` covers in this block; null if it covers none (a triple click ends at
 *  the start of the next block, without any of its text). */
export function linesOf(range: Range, el: Element, block: Block, first: number): [number, number] | null {
  let out: [number, number] | null = null;
  for (const c of chunksOf(el, block, first)) {
    if (within(range, c)) out = out ? [Math.min(out[0], c.lines[0]), Math.max(out[1], c.lines[1])] : [...c.lines];
  }
  return out;
}

/** The other way: where lines a–b of the source are in this block, on the page; null if nothing there shows them. */
export function rangeOf(lines: [number, number], el: Element, block: Block, first: number): Range | null {
  const hit = chunksOf(el, block, first).filter((c) => c.lines[0] <= lines[1] && c.lines[1] >= lines[0]
    && (c.node.nodeType !== 3 || (c.node as Text).data.slice(c.start, c.end).trim()));
  if (!hit.length) return null;
  const range = el.ownerDocument.createRange();
  const [a, b] = [hit[0], hit[hit.length - 1]];
  if (a.node.nodeType === 3) range.setStart(a.node, a.start + (/^\s*/.exec((a.node as Text).data.slice(a.start, a.end))![0].length));
  else range.setStartBefore(a.node);
  if (b.node.nodeType === 3) range.setEnd(b.node, b.start + (b.node as Text).data.slice(b.start, b.end).trimEnd().length);
  else range.setEndAfter(b.node);
  return range;
}
