// @ts-check
// The host's half of the engine's bridge that needs no VS Code: which files a document may reach (the web view shows
// untrusted Markdown, so this is a trust boundary) and what was last read. Mirrors src/MdViewerr/Services:
// PathGuard, LinkPolicy, ReviewStore. Pure Node, so test.js runs it directly.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MARKDOWN = ['.md', '.markdown', '.mdown', '.mkd', '.txt'];
const IMAGES = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico', '.svg'];
const ROOT_MARKERS = ['.git', '.obsidian', 'mkdocs.yml', '.mdviewerr-root'];
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;

const win = process.platform === 'win32';
/** Paths compare without case where the file system usually ignores it. */
const fold = (/** @type {string} */ p) => (win || process.platform === 'darwin' ? p.toLowerCase() : p);
const isMarkdown = (/** @type {string} */ p) => MARKDOWN.includes(path.extname(p).toLowerCase());
const isImage = (/** @type {string} */ p) => IMAGES.includes(path.extname(p).toLowerCase());

/** `file` is `folder` or below it. */
function inside(/** @type {string} */ folder, /** @type {string} */ file) {
  const rel = path.relative(fold(folder), fold(file));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

/** Network, device or stream by its spelling alone: refused before any file-system call (opening \\host leaks credentials). */
function blockedSpelling(/** @type {string} */ p) {
  if (!p.trim() || p.includes('\0')) return true;
  if (/^[\\/]{2}/.test(p) || /^\\\?\?\\/.test(p)) return true;
  if (!win) return false;
  return /:/.test(p.replace(/^[a-z]:[\\/]/i, '')); // a.png:stream, C:relative, scheme:
}

/** Links and junctions followed by reading their targets, never by opening through them; null = refused. */
function canonical(/** @type {string} */ p, depth = 0) {
  if (depth > 8 || blockedSpelling(p)) return null;
  const full = path.resolve(p);
  const { root } = path.parse(full);
  const parts = full.slice(root.length).split(path.sep).filter(Boolean);
  let cur = root;
  for (let i = 0; i < parts.length; i++) {
    cur = path.join(cur, parts[i]);
    let target;
    try { target = fs.readlinkSync(cur); } catch { continue; } // not a link, or not there
    if (win) target = target.replace(/^\\\\\?\\(?=[a-z]:\\)/i, ''); // how Windows spells a local junction's target
    if (blockedSpelling(target)) return null;
    return canonical(path.resolve(path.dirname(cur), target, ...parts.slice(i + 1)), depth + 1);
  }
  return full;
}

/** What a document may link to: the nearest repo / vault / site root above it, else the workspace folder, else its own folder. */
function rootFor(/** @type {string} */ file, /** @type {string | undefined} */ workspaceFolder, home = os.homedir()) {
  const dir = path.dirname(file);
  if (/^[\\/]{2}/.test(dir)) return dir; // don't probe parents on a share
  const tooWide = (/** @type {string} */ d) => d === path.dirname(d) || fold(d) === fold(home);
  for (let d = dir; ; d = path.dirname(d)) {
    if (ROOT_MARKERS.some((m) => fs.existsSync(path.join(d, m)))) return tooWide(d) ? dir : d;
    if (d === path.dirname(d)) break;
  }
  return workspaceFolder && !tooWide(workspaceFolder) && inside(workspaceFolder, file) ? workspaceFolder : dir;
}

const decode = (/** @type {string} */ s) => { try { return decodeURIComponent(s); } catch { return null; } };

/** A relative link ("/x" = from the root) → its canonical path, or null when it isn't local or leaves the root. */
function resolveLink(/** @type {string} */ root, /** @type {string} */ fromDir, /** @type {unknown} */ href) {
  if (typeof href !== 'string') return null;
  const rel = decode(href.trim().split(/[#?]/)[0]);
  if (!rel || /^[a-z][a-z0-9+.-]*:/i.test(rel) || blockedSpelling(rel)) return null;
  const full = canonical(path.join(/^[\\/]/.test(rel) ? root : fromDir, rel));
  const base = canonical(root);
  return full && base && inside(base, full) ? full : null;
}

/**
 * The one decision for an image as written in a document in `fromDir`.
 * serve: inside the root, or allowed by the user · outside: local, the user may allow it · refused: network, never.
 * @param {(p: string) => boolean} allowed
 * @returns {{ verdict: 'serve' | 'outside' | 'refused' | 'none', path: string }}
 */
function resolveImage(/** @type {string} */ root, /** @type {string} */ fromDir, /** @type {string} */ href, allowed) {
  let ref = decode(href.trim());
  if (ref === null) return { verdict: 'refused', path: href };
  ref = ref.replace(win ? /^file:\/\/\/(?=[a-z]:)/i : /^file:\/\/(?=\/)/i, '').split(/[#?]/)[0];
  if (!ref) return { verdict: 'none', path: href };
  if (blockedSpelling(ref) || /^[a-z][a-z0-9+.-]+:/i.test(ref)) return { verdict: 'refused', path: ref };
  const isFileUrl = /^\s*file:/i.test(href);
  const absolute = win ? /^[a-z]:/i.test(ref) : isFileUrl;
  const full = absolute ? path.normalize(ref) : path.join(/^[\\/]/.test(ref) ? root : fromDir, ref);
  if (!isImage(full)) return { verdict: 'none', path: full };
  // Outside by its spelling: say so without touching the disk (it may be a mapped network drive).
  if (!inside(root, full) && !allowed(full)) return { verdict: 'outside', path: full };
  const canon = canonical(full);
  const base = canonical(root);
  if (!canon || !base) return { verdict: 'refused', path: full };
  return { verdict: inside(base, canon) || allowed(canon) ? 'serve' : 'outside', path: canon };
}

/**
 * Where a comment's text is now, as 0-based lines: whole lines that read exactly as when it was made, the nearest to
 * where it was. Null: that text has changed — the comment has been acted on (or no longer fits).
 */
function placeComment(/** @type {string} */ text, /** @type {{ quote: string, lines: [number, number] }} */ note) {
  const split = (/** @type {string} */ s) => s.split(/\r\n|\r|\n/);
  const [all, quote] = [split(text), split(note.quote)];
  let best = null;
  for (let i = 0; i + quote.length <= all.length; i++) {
    if (!quote.every((l, k) => all[i + k] === l)) continue;
    if (best === null || Math.abs(i + 1 - note.lines[0]) < Math.abs(best + 1 - note.lines[0])) best = i;
  }
  return best === null ? null : { first: best, last: best + quote.length - 1 };
}

/** The comments as the agent reads them. */
function commentList(/** @type {string} */ file, /** @type {{ first: number, last: number, quote: string, comment: string }[]} */ notes) {
  if (!notes.length) return `No open review comments on ${file}\n`;
  const quoted = (/** @type {string} */ s) => s.split(/\r\n|\r|\n/).map((l) => `> ${l}`).join('\n');
  return `The user's review comments on ${file} (made in SuzuriMD). Each: the lines, the text there, then the comment.\n`
    + [...notes].sort((a, b) => a.first - b.first).map((n) => `\n## Lines ${n.first + 1}-${n.last + 1}\n\n${quoted(n.quote)}\n\n${n.comment}\n`).join('');
}

/** The image type the first bytes prove, or null: a renamed file isn't an image. */
function sniffImage(/** @type {Buffer} */ b) {
  const at = (/** @type {number} */ from, /** @type {number} */ to) => b.toString('latin1', from, to);
  if (at(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (at(0, 3) === '\xff\xd8\xff') return 'image/jpeg';
  if (/^GIF8[79]a$/.test(at(0, 6))) return 'image/gif';
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return 'image/webp';
  if (/^ftypavi[fs]$/.test(at(4, 12))) return 'image/avif';
  if (at(0, 2) === 'BM' && b.length >= 14) return 'image/bmp';
  if (at(0, 4) === '\0\0\x01\0') return 'image/x-icon';
  const text = b.toString('utf8', 0, 1024).replace(/^[\ufeff\s]+/, '');
  return text.startsWith('<') && /<svg/i.test(text) ? 'image/svg+xml' : null; // as <img>, SVG never runs script
}

/** The image as a data: URI, or null (missing, too large, not an image). */
async function readImage(/** @type {string} */ file) {
  try {
    if ((await fs.promises.stat(file)).size > MAX_IMAGE_BYTES) return null;
    const bytes = await fs.promises.readFile(file);
    const type = sniffImage(bytes);
    return type && `data:${type};base64,${bytes.toString('base64')}`;
  } catch { return null; }
}

/**
 * Per file, on this machine only: the text last read (.md), the comments (.notes.json) and the changes ticked off
 * (.seen.json). Named by a hash of the path. Failing to write is not an error: a review baseline is a convenience.
 */
class ReviewStore {
  static MAX_FILES = 200;
  static MAX_FILE_BYTES = 8 * 1024 * 1024;
  static MAX_TOTAL_BYTES = 64 * 1024 * 1024;

  constructor(/** @type {string} */ dir) { this.dir = dir; }

  file(/** @type {string} */ doc, /** @type {'.md' | '.notes.json' | '.seen.json'} */ ext) {
    return path.join(this.dir, crypto.createHash('sha256').update(fold(path.resolve(doc))).digest('hex').slice(0, 32) + ext);
  }

  load(/** @type {string} */ doc, /** @type {'.md' | '.notes.json' | '.seen.json'} */ ext) {
    try { return fs.readFileSync(this.file(doc, ext), 'utf8'); } catch { return undefined; }
  }

  /** `text` is now what was last read; the ticks belonged to the earlier baseline. */
  markRead(/** @type {string} */ doc, /** @type {string} */ text) {
    if (Buffer.byteLength(text) > ReviewStore.MAX_FILE_BYTES) return;
    try {
      if (this.load(doc, '.md') !== text) fs.rmSync(this.file(doc, '.seen.json'), { force: true });
      this.write(this.file(doc, '.md'), text);
      this.prune();
    } catch { /* see above */ }
  }

  /** A JSON array from the page; an empty one removes the file. */
  saveList(/** @type {string} */ doc, /** @type {'.notes.json' | '.seen.json'} */ ext, /** @type {unknown} */ list) {
    if (!Array.isArray(list)) return;
    const json = JSON.stringify(list);
    if (json.length > 512 * 1024) return;
    try {
      if (list.length) this.write(this.file(doc, ext), json);
      else fs.rmSync(this.file(doc, ext), { force: true });
    } catch { /* see above */ }
  }

  write(/** @type {string} */ file, /** @type {string} */ text) {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', text);
    fs.renameSync(file + '.tmp', file);
  }

  prune() {
    const files = fs.readdirSync(this.dir).filter((f) => f.endsWith('.md'))
      .map((f) => { const p = path.join(this.dir, f); const s = fs.statSync(p); return { p, at: s.mtimeMs, size: s.size }; })
      .sort((a, b) => b.at - a.at);
    let total = 0;
    files.forEach((f, i) => { total += f.size; if (i >= ReviewStore.MAX_FILES || total > ReviewStore.MAX_TOTAL_BYTES) fs.rmSync(f.p, { force: true }); });
  }
}

module.exports = { inside, canonical, rootFor, resolveLink, resolveImage, sniffImage, readImage, placeComment, commentList, isMarkdown, isImage, ReviewStore };
