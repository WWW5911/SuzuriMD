// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseBlocks, renderDocument } from '../src/core';
import { askComment, decorate, newNote, parseNotes, place, promptText } from '../src/annotations';

// Task 44: comments anchor to their blocks, survive edits elsewhere, and become a prompt with exact lines.
const v1 = '# Spec\r\n\r\nIntro.\r\n\r\nThe API returns 200\r\non success.\r\n\r\n- one\r\n- two\r\n';
const blocks1 = parseBlocks(v1);
const para = blocks1.findIndex((b) => v1.slice(b.sourceStart, b.sourceEnd).startsWith('The API'));

describe('comments', () => {
  it('line ranges are exact in CRLF files; the quote is the block source', () => {
    const { quote, lines } = newNote(v1, blocks1, para, para, 'x');
    expect(lines).toEqual([5, 6]);
    expect(quote).toBe('The API returns 200\r\non success.');
    expect(newNote(v1, blocks1, 0, 0, 'x').lines).toEqual([1, 1]);
  });

  it('re-anchored after edits elsewhere; outdated when its own text changed', () => {
    const note = newNote(v1, blocks1, para, para, 'Say which status codes.');
    const v2 = '# Spec\r\n\r\nA new paragraph above.\r\n\r\nIntro.\r\n\r\nThe API returns 200\r\non success.\r\n\r\n- one\r\n- two\r\n';
    const b2 = parseBlocks(v2);
    const [moved] = place([note], b2, v2);
    expect(moved.outdated).toBe(false);
    expect(moved.lines).toEqual([7, 8]); // followed its text down
    const v3 = v1.replace('returns 200', 'returns 201');
    const [stale] = place([note], parseBlocks(v3), v3);
    expect(stale.outdated).toBe(true);
  });

  it('on one item: its line only, kept while the rest of the list changes, outdated when it does', () => {
    const md = '# T\r\n\r\n- a\r\n- b\r\n- c\r\n';
    const note = newNote(md, parseBlocks(md), 1, 1, 'why?', [5, 5]);
    expect(note).toMatchObject({ quote: '- c', lines: [5, 5], from: 2 });
    const at = (v: string) => place([note], parseBlocks(v), v)[0];
    expect(at(md)).toMatchObject({ first: 1, last: 1, lines: [5, 5], outdated: false });
    expect(at('New.\r\n\r\n' + md)).toMatchObject({ first: 2, lines: [7, 7] }); // the list moved
    expect(at(md.replace('- a', '- A\r\n- a2'))).toMatchObject({ first: 1, lines: [6, 6], outdated: false }); // another item changed
    expect(at(md.replace('- c', '- C'))).toMatchObject({ lines: [5, 5], outdated: true });
    expect(promptText('t.md', [at(md)])).toContain('1. Line 5:\n   > - c\n   why?');
    expect(parseNotes(JSON.stringify([note, { ...note, from: -1 }]))).toEqual([note]);
  });

  it('the prompt: path, lines, quoted source, comment; outdated ones say so and keep their original quote', () => {
    const a = newNote(v1, blocks1, para, para, 'Say which status codes.');
    const list = blocks1.findIndex((b) => b.type === 'bullet_list');
    const b = newNote(v1, blocks1, list, list, 'Add a third item.\nAnd sort them.');
    const v3 = v1.replace('- two', '- TWO');
    const b3 = parseBlocks(v3);
    const text = promptText('C:\\docs\\spec.md', place([b, a], b3, v3));
    expect(text).toBe([
      'Review comments on C:\\docs\\spec.md',
      '',
      '1. Lines 5-6:',
      '   > The API returns 200',
      '   > on success.',
      '   Say which status codes.',
      '',
      '2. Lines 8-9 (the text has changed since this comment; quoted as it was):',
      '   > - one',
      '   > - two',
      '   Add a third item.',
      '   And sort them.',
      '',
    ].join('\n'));
  });

  it('notes from storage are validated', () => {
    const ok = newNote(v1, blocks1, 0, 0, 'x');
    expect(parseNotes(JSON.stringify([ok, { keys: 'no' }, null, { ...ok, lines: [1] }]))).toEqual([ok]);
    expect(parseNotes('not json')).toEqual([]);
    expect(parseNotes(JSON.stringify(Array(600).fill(ok)))).toHaveLength(500);
  });
});

describe('comments on the page', () => {
  afterEach(() => { vi.useRealTimers(); document.querySelector('.md-doc')?.remove(); });

  const md = '- a\n- b\n- c\n';
  /** Every text range is 20 px high at its line; the column ends at `right` in a 1024 px window. */
  function show(right: number) {
    const { root, blocks } = renderDocument(md);
    document.body.append(root);
    const rect = (left: number, top: number, r: number, bottom: number) => ({ left, top, right: r, bottom, width: r - left, height: bottom - top }) as DOMRect;
    Range.prototype.getBoundingClientRect = function () { const n = 'abc'.indexOf(this.toString()[0]); return rect(40, n * 20, 80, n * 20 + 20); };
    root.children[0].getBoundingClientRect = () => rect(20, 0, right, 60);
    const note = newNote(md, blocks, 0, 0, 'Say why', [2, 2]);
    const act = { edit: vi.fn(), remove: vi.fn() };
    decorate(root as HTMLElement, place([note], blocks, md), md, blocks, act);
    return { root, note, act, over: (y: number) => root.querySelector('li')!.dispatchEvent(Object.assign(new Event('pointermove', { bubbles: true }), { clientX: 50, clientY: y, buttons: 0 })) };
  }

  it('beside its own line, editable there; nothing in the document itself, no browser tooltip', () => {
    const { root, note, act } = show(600);
    const view = document.querySelector<HTMLElement>('.margin-note')!;
    expect(view.hidden).toBe(false);
    expect(view.style.top).toBe('20px'); // line 2, not the top of the list
    expect(view.querySelector('.note-lines')!.textContent).toBe('L2');
    view.querySelector<HTMLElement>('.note-text')!.click();
    view.querySelector<HTMLElement>('.note-edit')!.click();
    expect(act.edit.mock.calls).toEqual([[note], [note]]);
    expect(root.innerHTML).not.toContain('Say why');
  });

  it('no room: a card, over its own line only', () => {
    vi.useFakeTimers();
    const { note, act, over } = show(1000);
    expect(document.querySelector<HTMLElement>('.margin-note')!.hidden).toBe(true);
    over(50); vi.advanceTimersByTime(500);
    expect(document.querySelector('.note-card')).toBeNull(); // another item of the list
    over(30); vi.advanceTimersByTime(500);
    expect(document.querySelector('.note-card .note-text')!.textContent).toBe('Say why');
    document.querySelector<HTMLElement>('.note-card .note-delete')!.click();
    expect(act.remove).toHaveBeenCalledWith(note);
    over(50); vi.advanceTimersByTime(500);
    expect(document.querySelector('.note-card')).toBeNull();
  });

  it('editing starts from the earlier text', async () => {
    const asked = askComment('- b', [2, 2], 'Say why');
    const text = document.querySelector<HTMLTextAreaElement>('.note-dialog textarea')!;
    expect(text.value).toBe('Say why');
    text.value = 'Say when';
    const d = document.querySelector('dialog')!;
    if (typeof d.close !== 'function') d.close = (v?: string) => { d.returnValue = v ?? ''; d.dispatchEvent(new Event('close')); };
    text.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    expect(await asked).toBe('Say when');
  });
});
