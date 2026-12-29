import { postEvent } from './bridge';
import { PENCIL } from './brand';
import { lineStarts, type Block } from './core/blocks';
import { highlighting } from './core/render/code';
import { lineAt } from './editor';
import { t } from './i18n';
import { rangeOf } from './lines';

/**
 * Task 44: comments on blocks — kept on this machine beside the review baseline, never written into the .md — and
 * "Copy as prompt": every comment with its file, line range and quoted source, ready to paste to an agent.
 * A comment is on whole source lines (one item of a list, not the list): `quote`, starting `from` lines into the run
 * of blocks `keys` (their source, as live reload uses). After an edit it is found again wherever those went, or
 * flagged "outdated" (its original quote and lines are kept, so the prompt still says what it was about).
 */
export interface Note { keys: string[]; quote: string; comment: string; lines: [number, number]; at: number; from?: number }
/** `lines`: where it is now (outdated: where it was). */
export interface Placed { note: Note; first: number; last: number; lines: [number, number]; outdated: boolean }

const MAX_NOTES = 500;

export function parseNotes(json: unknown): Note[] {
  try {
    const raw = typeof json === 'string' ? JSON.parse(json) : json;
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, MAX_NOTES).filter((n): n is Note =>
      !!n && Array.isArray(n.keys) && n.keys.length > 0 && n.keys.every((k: unknown) => typeof k === 'string')
      && typeof n.quote === 'string' && typeof n.comment === 'string'
      && Array.isArray(n.lines) && n.lines.length === 2 && n.lines.every((x: unknown) => Number.isInteger(x)) && typeof n.at === 'number'
      && (n.from === undefined || (Number.isInteger(n.from) && n.from >= 0)));
  } catch {
    return [];
  }
}

const split = (s: string) => s.split(/\r\n|\r|\n/);

/**
 * Where each note is now: on the same run of blocks, else on the nearest lines that still read as it quotes (another
 * item of its list has changed); else outdated, with the lines it was made on.
 */
export function place(notes: Note[], blocks: Block[], markdown: string): Placed[] {
  let all: string[] | undefined;
  return notes.map((note) => {
    const quote = split(note.quote);
    for (let i = 0; i + note.keys.length <= blocks.length; i++) {
      if (!note.keys.every((k, n) => blocks[i + n].key === k)) continue;
      const a = lineAt(markdown, blocks[i].sourceStart) + (note.from ?? 0);
      return { note, first: i, last: i + note.keys.length - 1, lines: [a, a + quote.length - 1], outdated: false };
    }
    all ??= split(markdown);
    let best = 0;
    for (let i = 1; i + quote.length - 1 <= all.length; i++) {
      if (quote.every((l, k) => all![i - 1 + k] === l) && (!best || Math.abs(i - note.lines[0]) < Math.abs(best - note.lines[0]))) best = i;
    }
    if (best) {
      const starts = lineStarts(markdown);
      const lines: [number, number] = [best, best + quote.length - 1];
      const on = (line: number) => blocks.findIndex((b) => !b.derived && b.sourceStart <= starts[line - 1] && starts[line - 1] < b.sourceEnd);
      const [first, last] = lines.map(on);
      if (first >= 0 && last >= 0) return { note, first, last, lines, outdated: false };
    }
    return { note, first: -1, last: -1, lines: note.lines, outdated: true };
  });
}

/** A comment on blocks first..last, or on just the source `lines` (1-based) of them. Quotes whole lines. */
export function newNote(markdown: string, blocks: Block[], first: number, last: number, comment: string, lines?: [number, number]): Note {
  const top = lineAt(markdown, blocks[first].sourceStart);
  const [a, b] = lines ?? [top, lineAt(markdown, Math.max(blocks[first].sourceStart, blocks[last].sourceEnd - 1))];
  const starts = lineStarts(markdown);
  const quote = markdown.slice(starts[a - 1], starts[b] ?? markdown.length).replace(/[\r\n]+$/, '');
  return { keys: blocks.slice(first, last + 1).map((x) => x.key), quote, comment, lines: [a, a + split(quote).length - 1], at: Date.now(), ...(a > top ? { from: a - top } : {}) };
}

const inOrder = (placed: Placed[]) => [...placed].sort((a, b) => (a.outdated === b.outdated ? a.lines[0] - b.lines[0] || a.lines[1] - b.lines[1] : a.outdated ? 1 : -1));
export const lineLabel = ([a, b]: [number, number]) => (a === b ? `L${a}` : `L${a}\u2013${b}`);

/** The review as a prompt: one entry per comment, in document order (outdated ones last, marked). */
export function promptText(path: string, placed: Placed[]): string {
  const out = [t('Review comments on {path}', { path }), ''];
  inOrder(placed).forEach((p, n) => {
    const [a, b] = p.lines;
    const head = p.outdated
      ? (a === b ? t('Line {a} (the text has changed since this comment; quoted as it was):', { a }) : t('Lines {a}-{b} (the text has changed since this comment; quoted as it was):', { a, b }))
      : (a === b ? t('Line {a}:', { a }) : t('Lines {a}-{b}:', { a, b }));
    out.push(`${n + 1}. ${head}`);
    for (const l of split(p.note.quote)) out.push(`   > ${l}`);
    for (const l of split(p.note.comment)) out.push(`   ${l}`);
    out.push('');
  });
  return out.join('\n').trimEnd() + '\n';
}

/** The comment editor, for a new comment or an `earlier` one: a native modal; Ctrl+Enter saves, Esc cancels. Resolves
 *  to the text, or null. */
export function askComment(quote: string, lines: [number, number], earlier = '', doc: Document = document): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'note-dialog';
    dialog.setAttribute('aria-label', t('Comment'));
    const form = doc.createElement('form');
    form.method = 'dialog';
    const q = doc.createElement('blockquote');
    q.textContent = quote.length > 240 ? `${quote.slice(0, 239)}…` : quote;
    const at = Object.assign(doc.createElement('span'), { className: 'note-lines', textContent: lineLabel(lines) });
    const text = doc.createElement('textarea');
    text.value = earlier;
    text.name = 'comment';
    text.rows = 4;
    text.placeholder = t('Comment for whoever edits this next…');
    text.setAttribute('aria-label', t('Comment'));
    const cancel = Object.assign(doc.createElement('button'), { type: 'submit', value: 'cancel', textContent: t('Cancel') });
    const save = Object.assign(doc.createElement('button'), { type: 'submit', value: 'save', textContent: t('Save'), className: 'primary' });
    const actions = doc.createElement('div');
    actions.className = 'actions';
    actions.append(cancel, save);
    form.append(at, q, text, actions);
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); dialog.close('save'); }
    });
    dialog.append(form);
    dialog.addEventListener('close', () => {
      const v = text.value.trim();
      dialog.remove();
      resolve(dialog.returnValue === 'save' && v ? v : null);
    });
    doc.body.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    text.focus();
  });
}

export interface NoteActions { edit(note: Note): void; remove(note: Note): void }

/** The pencil: in the margin, the card and the panel. */
export function editNote(note: Note, act: NoteActions): HTMLButtonElement {
  const b = Object.assign(document.createElement('button'), { type: 'button' as const, className: 'note-edit', innerHTML: PENCIL, title: t('Edit this comment') });
  b.setAttribute('aria-label', t('Edit this comment'));
  b.addEventListener('click', () => act.edit(note));
  return b;
}

/** One comment as shown in the margin and in the hover card: its lines, edit, delete, the text (a click edits it too). */
function noteView(p: Placed, act: NoteActions, doc: Document): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'note-view';
  const head = doc.createElement('div');
  head.className = 'note-head';
  const at = Object.assign(doc.createElement('span'), { className: 'note-lines', textContent: lineLabel(p.lines) });
  const edit = editNote(p.note, act);
  const del = Object.assign(doc.createElement('button'), { type: 'button', className: 'note-delete', textContent: '\u00D7' });
  del.title = t('Delete this comment');
  del.setAttribute('aria-label', t('Delete comment: {comment}', { comment: p.note.comment }));
  head.append(at, edit, del);
  const text = Object.assign(doc.createElement('p'), { className: 'note-text', textContent: p.note.comment });
  text.addEventListener('click', () => { if (getSelection()?.isCollapsed !== false) act.edit(p.note); }); // selecting its text isn't a click
  del.addEventListener('click', () => act.remove(p.note));
  el.append(head, text);
  return el;
}

/**
 * The comments beside the page, in a layer over it (the document's own elements stay as they are: copy, find and export
 * never see a comment). Each: the commented text tinted, a bar in the right margin along exactly that text, and the
 * comment next to it when the margin has room. Without room, a card shows it while the pointer is on the text.
 */
interface Item { p: Placed; range: Range; blocks: HTMLElement[]; bar: HTMLElement; note: HTMLElement; box: { left: number; top: number; right: number; bottom: number } | null }
const MIN_NOTE_SPACE = 110; // a narrower margin is unreadable: the card instead
let layer: HTMLElement | null = null;
let card: HTMLElement | null = null;
let items: Item[] = [];
let actions: NoteActions;
let resized: ResizeObserver | null = null;
let timer = 0;

export function decorate(root: HTMLElement | null, placed: Placed[], markdown: string, blocks: Block[], act: NoteActions): void {
  const doc = document;
  for (const i of items) for (const b of i.blocks) b.classList.remove('annotated');
  hideCard();
  resized?.disconnect();
  items = [];
  actions = act;
  if (!layer) {
    if (!placed.length) return;
    layer = doc.createElement('div');
    layer.className = 'note-layer';
    doc.body.append(layer);
    doc.addEventListener('pointermove', hover);
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideCard(); });
  }
  const els = root ? [...root.children].filter((c): c is HTMLElement => c.classList.contains('md-block')) : [];
  for (const p of inOrder(placed)) {
    if (p.outdated || !els[p.first] || !els[p.last]) continue;
    const on = els.slice(p.first, p.last + 1);
    const part = (i: number) => rangeOf(p.lines, els[i], blocks[i], lineAt(markdown, blocks[i].sourceStart));
    const range = doc.createRange();
    const find = () => {
      const [a, b] = [part(p.first), part(p.last)]; // null: nothing written there (a picture, a rule): the block
      if (a) range.setStart(a.startContainer, a.startOffset); else range.setStartBefore(els[p.first]);
      if (b) range.setEnd(b.endContainer, b.endOffset); else range.setEndAfter(els[p.last]);
    };
    find();
    for (const x of on) for (const code of x.querySelectorAll('code')) { // colouring it replaces its text
      void highlighting.get(code)?.then(() => { if (items.some((i) => i.range === range)) { find(); layout(); } });
    }
    for (const x of on) x.classList.add('annotated');
    const bar = Object.assign(doc.createElement('div'), { className: 'note-bar' });
    const note = noteView(p, act, doc);
    note.classList.add('margin-note');
    items.push({ p, range, blocks: on, bar, note, box: null });
  }
  layer.replaceChildren(...items.flatMap((i) => [i.bar, i.note]));
  if (typeof Highlight === 'function') {
    const h = new Highlight(...items.map((i) => i.range));
    h.priority = -1; // under the find and review marks
    CSS.highlights.set('note', h);
  }
  if (!items.length || !root) return;
  layout();
  if (typeof ResizeObserver === 'function') { // the window or anything in the page growing, the panel, the text width
    resized = new ResizeObserver(layout);
    for (const el of [root, doc.querySelector('.related'), textBlock(root), ...items.flatMap((i) => i.blocks)]) if (el) resized.observe(el);
  }
}
/** A block as wide as the text column. */
const textBlock = (root: Element) => root.querySelector('.md-block:not(.md-table):not(.md-fence)');

/** Bars and margin notes at their text; notes that would overlap move down. */
function layout(): void {
  if (!layer) return;
  const o = layer.getBoundingClientRect();
  const panel = document.querySelector('.related')?.getBoundingClientRect();
  const edge = panel && panel.width > 0 ? panel.left - 16 : innerWidth - 56; // clear the panel, or its button
  // A narrow table isn't the text's edge: a note beside it could reach down over the next paragraph.
  const root = items[0]?.blocks[0].parentElement;
  const column = (root && textBlock(root)?.getBoundingClientRect().right) ?? 0;
  let free = -Infinity;
  for (const i of items) {
    const r = i.range.getBoundingClientRect();
    const cols = i.blocks.map((b) => b.getBoundingClientRect());
    const right = Math.max(column, ...cols.map((c) => c.right));
    i.box = r.height ? { left: Math.min(...cols.map((c) => c.left)) - o.left, right: right + 12 - o.left, top: r.top - o.top, bottom: r.bottom - o.top } : null; // folded away
    const width = edge - right - 21;
    i.bar.hidden = !i.box;
    i.note.hidden = !i.box || width < MIN_NOTE_SPACE - 21;
    if (!i.box) continue;
    i.bar.style.cssText = `left:${right + 9 - o.left}px;top:${i.box.top}px;height:${r.height}px`;
    if (i.note.hidden) continue;
    const top = Math.max(i.box.top, free);
    i.note.style.cssText = `left:${right + 21 - o.left}px;top:${top}px;width:${width}px`;
    free = top + i.note.offsetHeight + 8;
  }
}

/** The pointer on commented text: its bar and margin note stand out; with no margin note, the card. */
function hover(e: PointerEvent): void {
  const on = e.target as Element | null;
  if (!layer || !items.length || e.buttons) return;
  if (card?.contains(on)) return void clearTimeout(timer);
  const o = layer.getBoundingClientRect();
  const [x, y] = [e.clientX - o.left, e.clientY - o.top];
  const inPage = !!on?.closest?.('.md-doc, .note-layer');
  const hit = items.filter((i) => i.note.contains(on) || (inPage && !on!.closest('.margin-note') && i.box && x >= i.box.left && x <= i.box.right && y >= i.box.top - 2 && y <= i.box.bottom + 2));
  for (const i of items) for (const el of [i.bar, i.note]) el.classList.toggle('hot', hit.includes(i));
  const show = hit.filter((i) => i.note.hidden);
  const key = show.map((i) => items.indexOf(i)).join();
  clearTimeout(timer);
  if (key === (card?.dataset.notes ?? '')) return;
  timer = window.setTimeout(() => (show.length ? showCard(show, key, y) : hideCard()), show.length ? 150 : 250); // time to reach the card
}

function showCard(show: Item[], key: string, y: number): void {
  hideCard();
  card = document.createElement('div');
  card.className = 'note-card';
  card.dataset.notes = key;
  card.append(...show.map((i) => noteView(i.p, actions, document)));
  layer!.append(card);
  const o = layer!.getBoundingClientRect();
  const box = show[0].box!;
  const h = card.offsetHeight;
  const bottom = Math.max(...show.map((i) => i.box!.bottom));
  let top = bottom + 6; // under the text; a long passage: under the pointer
  if (top + h + o.top > innerHeight - 8) top = bottom - y > 60 ? y + 18 : box.top - h - 6;
  const left = Math.min(show[0].range.getBoundingClientRect().left - o.left, innerWidth - o.left - card.offsetWidth - 12);
  card.style.left = `${Math.max(8 - o.left, left)}px`;
  card.style.top = `${Math.max(8 - o.top, top)}px`;
}

function hideCard(): void {
  clearTimeout(timer);
  card?.remove();
  card = null;
}

/** Persist a file's notes through the host (it validates and stores them beside the review baseline). */
export function saveNotes(path: string, notes: Note[]): void {
  postEvent('notes-save', JSON.stringify({ path, notes }));
}
