// node --test vscode/test.js — the trust boundary (which files a document can reach) and the read history.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { rootFor, resolveLink, resolveImage, readImage, inside, placeComment, commentList, ReviewStore } = require('./host');

const tmp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'mdv-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const root = path.join(tmp, 'repo');
const docs = path.join(root, 'docs');
const out = path.join(tmp, 'secret');
fs.mkdirSync(docs, { recursive: true });
fs.mkdirSync(out);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync(path.join(docs, 'a b.png'), PNG);
fs.writeFileSync(path.join(out, 's.png'), PNG);
fs.writeFileSync(path.join(docs, 'fake.png'), 'password=1');
const no = () => false;

test('inside: a sibling with the same prefix is outside', () => {
  assert.ok(inside(root, docs) && inside(root, root) && inside(root, path.join(root, '..x')));
  assert.ok(!inside(root, root + '-other') && !inside(root, tmp));
});

test('rootFor: repo root, else workspace folder, else the folder; never the home folder', () => {
  const file = path.join(docs, 'x.md');
  assert.equal(rootFor(file, undefined, tmp), docs);
  assert.equal(rootFor(file, root, tmp), root);
  assert.equal(rootFor(file, out, tmp), docs);
  fs.mkdirSync(path.join(root, '.git'));
  assert.equal(rootFor(file, undefined, tmp), root);
  assert.equal(rootFor(file, undefined, root), docs);
});

test('links stay inside the root', () => {
  assert.equal(resolveLink(root, docs, 'x%20y.md#part'), path.join(docs, 'x y.md'));
  assert.equal(resolveLink(root, docs, '../top.md'), path.join(root, 'top.md'));
  assert.equal(resolveLink(root, docs, '/top.md'), path.join(root, 'top.md'));
  for (const bad of ['../../secret/s.md', '..%2F..%2Fsecret', '//host/x.md', '%2F%2Fhost/x.md', 'file:///x.md', 'command:x', 'vscode://x', 'a%00.md', '', '#x', null])
    assert.equal(resolveLink(root, docs, bad), null, String(bad));
  if (process.platform === 'win32') for (const bad of ['\\\\host\\x.md', 'C:/x.md', 'C%3A%5Cx.md', 'a.md:stream']) assert.equal(resolveLink(root, docs, bad), null, bad);
});

test('images: served inside, offered outside, never from the network', () => {
  const v = (href, allowed = no) => resolveImage(root, docs, href, allowed).verdict;
  assert.equal(v('a%20b.png'), 'serve');
  assert.equal(v('/docs/a b.png?x#y'), 'serve');
  assert.equal(v('../../secret/s.png'), 'outside');
  assert.equal(v('../../secret/s.png', (p) => p === path.join(out, 's.png')), 'serve');
  assert.equal(v('notes.md'), 'none');
  for (const bad of ['//host/s.png', '%5C%5Chost%5Cs.png', 'file://host/s.png', 'ftp://host/s.png'])
    if (process.platform === 'win32' || !bad.includes('%5C')) assert.equal(v(bad), 'refused', bad);
  const abs = 'file://' + (process.platform === 'win32' ? '/' : '') + path.join(out, 's.png').replace(/\\/g, '/');
  assert.equal(v(abs), 'outside');
});

test('a link or junction inside the root does not lead out of it', () => {
  fs.symlinkSync(out, path.join(docs, 'way-out'), 'junction');
  assert.equal(resolveLink(root, docs, 'way-out/s.md'), null);
  assert.equal(resolveImage(root, docs, 'way-out/s.png', no).verdict, 'outside');
});

test('readImage: what the bytes are, not what the name says', async () => {
  assert.match(String(await readImage(path.join(docs, 'a b.png'))), /^data:image\/png;base64,/);
  assert.equal(await readImage(path.join(docs, 'fake.png')), null);
  assert.equal(await readImage(path.join(docs, 'gone.png')), null);
});

test('ReviewStore: ticks belong to a baseline, comments do not', () => {
  const store = new ReviewStore(path.join(tmp, 'review'));
  const doc = path.join(docs, 'x.md');
  assert.equal(store.load(doc, '.md'), undefined);
  store.markRead(doc, 'one');
  store.saveList(doc, '.seen.json', ['k']);
  store.saveList(doc, '.notes.json', [{ comment: 'hi' }]);
  store.saveList(doc, '.notes.json', 'not a list');
  store.markRead(doc, 'one');
  assert.equal(store.load(doc, '.seen.json'), '["k"]');
  store.markRead(doc, 'two');
  assert.equal(store.load(doc, '.md'), 'two');
  assert.equal(store.load(doc, '.seen.json'), undefined);
  assert.equal(store.load(doc, '.notes.json'), '[{"comment":"hi"}]');
  store.saveList(doc, '.notes.json', []);
  assert.equal(store.load(doc, '.notes.json'), undefined);
});

test('a comment follows its text, and is done when that text changes', () => {
  const note = { quote: 'Same.', lines: [5, 5] };
  const at = (text, n = note) => placeComment(text, n)?.first ?? null;
  assert.equal(at('Same.\n\nx\n\nSame.\n'), 4); // of two, the one it was made on
  assert.equal(at('new\r\n\r\nSame.\r\n'), 2);
  assert.equal(at('Same. And more.\n'), null);
  assert.deepEqual(placeComment('a\n- one\n- two\n', { quote: '- one\r\n- two', lines: [1, 2] }), { first: 1, last: 2 });
});

test('the list the agent gets: in document order, the text quoted, the comment not', () => {
  const list = commentList('/w/a.md', [{ first: 4, last: 5, quote: 'x\r\ny', comment: 'second' }, { first: 0, last: 0, quote: 'T', comment: 'first' }]);
  assert.match(list, /^The user's review comments on \/w\/a\.md[^]*## Lines 1-1\n\n> T\n\nfirst\n\n## Lines 5-6\n\n> x\n> y\n\nsecond\n$/);
  assert.match(commentList('/w/a.md', []), /^No open/);
});
