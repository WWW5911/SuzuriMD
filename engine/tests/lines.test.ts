// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { linesOf, rangeOf } from '../src/lines';

/** The lines a selection of `text` maps to, and what those lines map back to on the page. */
function at(md: string, from: string, to = from): { lines: [number, number] | null; back: string } {
  const { root, blocks } = renderDocument(md);
  document.body.replaceChildren(root);
  const find = (s: string) => {
    const w = document.createTreeWalker(root, 4);
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) if (n.data.includes(s)) return { n, i: n.data.indexOf(s) };
    throw new Error(`not on the page: ${s}`);
  };
  const [a, b] = [find(from), find(to)];
  const r = document.createRange();
  r.setStart(a.n, a.i);
  r.setEnd(b.n, b.i + to.length);
  const el = a.n.parentElement!.closest('.md-block')!;
  const i = [...root.children].indexOf(el);
  const first = md.slice(0, blocks[i].sourceStart).split(/\r\n|\r|\n/).length;
  const lines = linesOf(r, el, blocks[i], first);
  return { lines, back: lines ? rangeOf(lines, el, blocks[i], first)?.toString().replace(/\s+/g, ' ').trim() ?? '' : '' };
}

describe('source lines of a selection', () => {
  it('one item of a list, not the list (nested, tasks, CRLF)', () => {
    const md = '# T\r\n\r\n- one\r\n- **two** x\r\n  - deep\r\n  - [ ] task\r\n- three\r\n';
    expect(at(md, 'two')).toEqual({ lines: [4, 4], back: 'two x' });
    expect(at(md, 'deep')).toEqual({ lines: [5, 5], back: 'deep' });
    expect(at(md, 'task')).toEqual({ lines: [6, 6], back: 'task' });
    expect(at(md, 'deep', 'three')).toEqual({ lines: [5, 7], back: 'deep task three' });
  });

  it('a loose list, with a paragraph, code and a formula in an item', () => {
    const md = '- a\n\n- b\n\n  more $x$ here\n\n  ```js\n  let q = 1;\n  let z = 2;\n  ```\n\n- c\n';
    expect(at(md, 'b').lines).toEqual([3, 3]);
    expect(at(md, 'here').lines).toEqual([5, 5]);
    expect(at(md, 'let z')).toEqual({ lines: [9, 9], back: 'let z = 2;' });
    expect(at(md, 'c').lines).toEqual([12, 12]);
  });

  it('a table row, a quoted paragraph', () => {
    const md = '| h | i |\n|---|---|\n| a | b |\n| c | d |\n';
    expect(at(md, 'h').lines).toEqual([1, 1]);
    expect(at(md, 'd')).toEqual({ lines: [4, 4], back: 'c d' });
    expect(at('> [!NOTE]\n> one\n>\n> two\n', 'two').lines).toEqual([4, 4]);
  });

  it('a line of a wrapped paragraph, of code', () => {
    expect(at('x\n\nfirst line\nsecond `code` line\nthird\n', 'code')).toEqual({ lines: [4, 4], back: 'second code line' });
    expect(at('第一行，\n第二行\n第三行\n', '第二行')).toEqual({ lines: [2, 2], back: '第二行' }); // no break on the page
    expect(at('```text\none\ntwo\nthree\n```\n', 'two')).toEqual({ lines: [3, 3], back: 'two' });
  });

  it('unsure: the whole item or block, never a wrong line', () => {
    expect(at('- a\n- see @fig:nope\n  and on\n- c\n', 'and on').lines).toEqual([2, 3]);
    expect(at('<ul><li>raw</li></ul>\n\n- a\n', 'raw').lines).toEqual([1, 1]);
    expect(at('- <b>x</b>\n- <li>stray</li>\n- z\n', 'z').lines).toEqual([1, 3]);
  });

  it('a selection that only touches the next block has no lines there', () => {
    const { root, blocks } = renderDocument('one\n\ntwo\n');
    const r = document.createRange();
    r.setStart(root.children[0].querySelector('p')!.firstChild!, 0);
    r.setEnd(root.children[1].querySelector('p')!, 0);
    expect(linesOf(r, root.children[1], blocks[1], 3)).toBeNull();
    expect(linesOf(r, root.children[0], blocks[0], 1)).toEqual([1, 1]);
  });
});
