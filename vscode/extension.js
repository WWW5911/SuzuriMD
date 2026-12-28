// @ts-check
// SuzuriMD inside VS Code: a read-only custom editor. The engine (engine/, built into webview/) is the desktop app's,
// unchanged; this file answers its messages (engine/src/bridge.ts) as src/MdViewerr/MainPage.xaml.cs does there.
// VS Code already does the rest: decoding, watching the file, git, the clipboard.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const host = require('./host');

const VIEW = 'suzurimd.reader';
const TRANSCLUDE_MAX = 2 * 1024 * 1024;

/** @type {Set<Reader>} */
const readers = new Set();
/** Images the user allowed, and folders trusted, outside a document's root: until VS Code closes. */
const allowedImages = new Set();
const trustedFolders = new Set();
const imageAllowed = (/** @type {string} */ p) => allowedImages.has(p) || [...trustedFolders].some((f) => host.inside(f, p));

const lang = (() => {
  const l = vscode.env.language.toLowerCase();
  return l.startsWith('zh') ? (/hant|tw|hk|mo/.test(l) ? 'zh-TW' : 'zh-CN') : l.startsWith('ja') ? 'ja' : 'en';
})();
/** @type {Record<string, string>} */
let words = {};
/** The engine's dictionaries serve the host too, as on the desktop. */
const t = (/** @type {string} */ key, /** @type {Record<string, string>} */ vars = {}) =>
  (words[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

/**
 * The comments, where other extensions and the agents behind them see them: as diagnostics (Problems; Copilot's
 * #problems), and as a file that Claude Code's extension attaches to the prompt in the terminal (see mention).
 * They stay when the reader closes. One whose text has since changed is left out: it has been acted on (the reader
 * still lists it, as changed).
 */
class Comments {
  /**
   * @param {vscode.ExtensionContext} context
   * @param {InstanceType<typeof host.ReviewStore>} store
   */
  constructor(context, store) {
    this.context = context; this.store = store;
    this.shown = vscode.languages.createDiagnosticCollection('suzurimd');
    /** @type {Map<string, number>} */
    this.open = new Map(); // comments not yet acted on, by file
    /** @type {Set<string>} */
    this.mentioned = new Set(); // already in the agent's prompt or conversation
    const forget = () => this.mentioned.clear(); // something starts or ends in a terminal: maybe another agent
    const files = vscode.workspace.createFileSystemWatcher('**/*.{md,markdown,mdown,mkd}'); // an agent's edit with no editor open
    const changed = (/** @type {vscode.Uri} */ uri) => { if (this.paths().includes(uri.fsPath)) void this.publish(uri.fsPath); };
    context.subscriptions.push(this.shown, files, files.onDidChange(changed), files.onDidDelete((uri) => this.shown.delete(uri)), files.onDidCreate(changed),
      vscode.workspace.onDidChangeTextDocument((e) => changed(e.document.uri)),
      vscode.window.onDidOpenTerminal(forget), vscode.window.onDidCloseTerminal(forget), vscode.window.onDidStartTerminalShellExecution(forget));
    for (const p of this.paths()) void this.publish(p);
  }

  /** The files of this workspace that have comments. @returns {string[]} */
  paths() { return this.context.workspaceState.get('commented', []); }

  async publish(/** @type {string} */ file) {
    const uri = vscode.Uri.file(file);
    /** @type {{ quote: string, comment: string, lines: [number, number] }[]} */
    let notes = [];
    try { notes = JSON.parse(this.store.load(file, '.notes.json') ?? '[]').filter((/** @type {any} */ n) => typeof n?.quote === 'string' && typeof n.comment === 'string' && Array.isArray(n.lines)); } catch { /* none */ }
    const others = this.paths().filter((p) => p !== file);
    if (this.paths().includes(file) !== notes.length > 0) await this.context.workspaceState.update('commented', notes.length ? [...others, file] : others);
    let text = '';
    try {
      const open = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === file && d.uri.scheme === 'file');
      text = open ? open.getText() : new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
    } catch { notes = []; } // gone
    const placed = notes.flatMap((n) => { const at = host.placeComment(text, n); return at ? [{ ...n, ...at }] : []; });
    this.shown.set(uri, placed.map((n) => {
      const d = new vscode.Diagnostic(new vscode.Range(n.first, 0, n.last, Number.MAX_SAFE_INTEGER), n.comment, vscode.DiagnosticSeverity.Information);
      d.source = "SuzuriMD: user's review comment"; // the agent reads this too
      return d;
    }));
    if (placed.length < (this.open.get(file) ?? 0)) this.mentioned.delete(file); // acted on: the next one is a new round
    this.open.set(file, placed.length);
    const list = this.listFile(file);
    if (!placed.length && !fs.existsSync(list)) return;
    try { fs.mkdirSync(path.dirname(list), { recursive: true }); fs.writeFileSync(list, host.commentList(file, placed)); } catch { /* the diagnostics are still there */ }
  }

  listFile(/** @type {string} */ file) {
    const name = path.basename(file).replace(/[^\p{L}\p{N}._-]+/gu, '-'); // an @-mention takes no # or quote
    return path.join(this.context.globalStorageUri.fsPath, 'comments', `${path.basename(this.store.file(file, '.md'), '.md').slice(0, 8)}-${name}`);
  }

  /**
   * Has Claude Code's extension put `@<the comments>` in the prompt of the Claude it is connected to, so that "I left
   * comments, fix them" is all there is to say. Once a round (unless asked `again`): the file is read when the prompt is sent. With no Claude
   * connected nothing happens. Its command takes the active text editor, so the list is one for a moment.
   */
  async mention(/** @type {string} */ file, /** @type {vscode.WebviewPanel} */ panel, again = false) {
    if (!this.open.get(file) || (this.mentioned.has(file) && !again) || !vscode.extensions.getExtension('anthropic.claude-code')) return;
    this.mentioned.add(file);
    const uri = vscode.Uri.file(this.listFile(file));
    try {
      await vscode.window.showTextDocument(uri, { viewColumn: panel.viewColumn, preview: false }); // a preview would replace the user's
      await vscode.commands.executeCommand('claude-code.insertAtMentioned');
    } catch { this.mentioned.delete(file); }
    const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((tab) => tab.input instanceof vscode.TabInputText && tab.input.uri.fsPath === uri.fsPath);
    await vscode.window.tabGroups.close(tabs);
    panel.reveal();
  }
}

async function gitApi() {
  try {
    const ext = vscode.extensions.getExtension('vscode.git');
    return ext && (await ext.activate()).getAPI(1);
  } catch { return undefined; } // git is off or not installed: nothing to compare with
}

class Reader {
  /**
   * @param {vscode.ExtensionContext} context
   * @param {InstanceType<typeof host.ReviewStore>} store
   * @param {Comments} comments
   * @param {vscode.LogOutputChannel} log
   * @param {vscode.TextDocument} doc
   * @param {vscode.WebviewPanel} panel
   */
  constructor(context, store, comments, log, doc, panel) {
    this.context = context; this.store = store; this.comments = comments; this.log = log; this.doc = doc; this.panel = panel;
    this.path = doc.uri.fsPath;
    this.root = host.rootFor(this.path, vscode.workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath);
    this.ready = false;
    this.visible = panel.visible;
    this.sent = doc.getText(); // what the page shows
    this.baseline = store.load(this.path, '.md') ?? this.sent; // what the changes are counted from
    /** @type {Set<string>} */ this.blocked = new Set(); // the only images the page may ask to allow
    /** @type {any} */ this.repo = undefined;
    /** @type {Set<string>} */ this.revisions = new Set();
    /** @type {NodeJS.Timeout | undefined} */ this.timer = undefined;

    const { webview } = panel;
    const dir = vscode.Uri.joinPath(context.extensionUri, 'webview');
    const media = vscode.Uri.joinPath(context.extensionUri, 'media');
    webview.options = { enableScripts: true, localResourceRoots: [dir, media] }; // never the document's folder: see image()
    webview.html = page(webview, dir, media);
    readers.add(this);

    /** @type {vscode.Disposable[]} */
    const subs = [
      webview.onDidReceiveMessage((raw) => this.receive(raw).catch((e) => log.error(e))),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document !== doc) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.update(), 100);
      }),
      panel.onDidChangeViewState(() => {
        if (this.visible && !panel.visible) this.leave();
        this.visible = panel.visible;
        this.update(); // what was written while it was hidden
      }),
    ];
    panel.onDidDispose(() => {
      clearTimeout(this.timer);
      if (this.visible) this.leave();
      readers.delete(this);
      subs.forEach((s) => s.dispose());
    });
    gitApi().then((git) => {
      if (!git || !readers.has(this)) return;
      const find = () => {
        const repo = git.getRepository(doc.uri);
        if (!repo || repo === this.repo) return;
        this.repo = repo;
        let head = repo.state.HEAD?.commit;
        subs.push(repo.state.onDidChange(() => {
          if (repo.state.HEAD?.commit === head) return;
          head = repo.state.HEAD?.commit;
          void this.listRevisions();
        }));
        void this.listRevisions();
      };
      subs.push(git.onDidOpenRepository(find));
      find();
    });
  }

  send(/** @type {object} */ message) { if (this.ready) void this.panel.webview.postMessage(message); }

  /** The reader leaves the document: what it shows has been read. (The page keeps its marks while it lives.) */
  leave() { if (this.ready) this.store.markRead(this.path, this.sent); }

  load(/** @type {object} */ more = {}) {
    this.send({ type: 'load', path: this.path, markdown: this.sent, base: path.dirname(this.path), ...more });
  }

  /** The file changed on disk or in an editor. A hidden page waits: it isn't read, and may not get messages. */
  update() {
    if (!this.ready || !this.panel.visible) return;
    const text = this.doc.getText();
    if (text === this.sent) return;
    this.sent = text;
    this.load();
  }

  sendSettings(open = false) {
    this.send({ type: 'settings', settings: { ...this.context.globalState.get('reading', {}), editing: false }, styles: [], open });
  }

  async listRevisions() {
    const { repo } = this;
    if (!repo?.state.HEAD?.commit) return; // no commits yet
    try {
      const [log, branches] = await Promise.all([repo.log({ maxEntries: 15, path: this.path }), repo.getBranches({ remote: false })]);
      const short = (/** @type {string} */ s) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
      const revisions = [
        { id: 'HEAD', label: t('the last commit (HEAD)') },
        ...log.map((/** @type {any} */ c) => ({ id: c.hash, label: [c.hash.slice(0, 7), short(c.message.split('\n')[0]), c.authorDate?.toISOString().slice(0, 10)].filter(Boolean).join(' · ') })),
        ...branches.filter((/** @type {any} */ b) => b.name && b.name !== repo.state.HEAD?.name).map((/** @type {any} */ b) => ({ id: `refs/heads/${b.name}`, label: t('branch {name}', { name: b.name }) })),
      ];
      this.revisions = new Set(revisions.map((r) => r.id));
      this.send({ type: 'git', path: this.path, revisions });
    } catch (e) { this.log.warn(`git: ${e}`); }
  }

  async gitText(/** @type {string} */ id) {
    if (!this.revisions.has(id)) return;
    let text = null;
    try {
      // git keeps LF where the file on disk may have CRLF: not a change
      text = (await this.repo.show(id, this.path)).replace(/^\ufeff/, '').replace(/\r?\n/g, this.doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
    } catch { /* the file isn't in that revision */ }
    this.send({ type: 'git-text', path: this.path, id, text });
  }

  /** [[name]] as Obsidian finds it: beside the note, from the root, then the shortest path of that name under the root. */
  async wiki(/** @type {string} */ fromDir, /** @type {string} */ name) {
    const file = host.isMarkdown(name) || host.isImage(name) ? name : `${name}.md`;
    const href = encodeURIComponent(file);
    for (const dir of [fromDir, this.root]) {
      const p = host.resolveLink(this.root, dir, href);
      if (p && fs.existsSync(p)) return p;
    }
    const glob = file.replace(/\\/g, '/').replace(/^\/+/, '').replace(/[[\]{}*?]/g, '?');
    if (glob.split('/').includes('..')) return null;
    const found = await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(this.root), `**/${glob}`), '**/node_modules/**', 50);
    const hit = found.map((u) => u.fsPath).sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
    return hit ? host.resolveLink(this.root, this.root, encodeURIComponent(path.relative(this.root, hit))) : null;
  }

  async transclude(/** @type {{ id: number, from: string, name: string }} */ { id, from, name }) {
    const fromDir = path.dirname(host.inside(this.root, from) ? from : this.path);
    const target = await this.wiki(fromDir, String(name));
    const answer = (/** @type {object} */ o) => this.send({ type: 'transclusion', id, ...o });
    if (!target || !host.isMarkdown(target)) return answer({ error: 'not found' });
    if (fs.statSync(target).size > TRANSCLUDE_MAX) return answer({ path: target, error: 'too large' });
    const markdown = (await vscode.workspace.openTextDocument(target)).getText();
    answer({ path: target, markdown, base: path.dirname(target) });
  }

  /** The page asks for an image by the engine's URL: the note's folder (b) and the reference as written (h). */
  async image(/** @type {{ id: number, src: string }} */ { id, src }) {
    const q = new URL(src).searchParams;
    const [dir, href] = [q.get('b') ?? '', q.get('h') ?? ''];
    let data = null;
    if (host.inside(this.root, dir)) {
      let { verdict, path: file } = host.resolveImage(this.root, dir, href, imageAllowed);
      if (verdict === 'serve' && !fs.existsSync(file) && !/[\\/:]/.test(href)) file = (await this.wiki(dir, decodeURIComponent(href))) ?? file;
      if (verdict === 'serve') data = await host.readImage(file);
      if (verdict === 'outside' || verdict === 'refused') {
        if (verdict === 'outside') this.blocked.add(file);
        this.send({ type: 'image-blocked', src, path: file, canAllow: verdict === 'outside' });
        return;
      }
    }
    this.send({ type: 'image', id, data });
  }

  async openLink(/** @type {string} */ href) {
    const target = host.resolveLink(this.root, path.dirname(this.path), href);
    if (!target) return;
    const uri = vscode.Uri.file(target);
    const stat = fs.statSync(target, { throwIfNoEntry: false });
    if (!stat) void vscode.window.showWarningMessage(t("{name} isn't there. It may have been moved, renamed or deleted.", { name: path.basename(target) }));
    else if (stat.isDirectory()) await vscode.commands.executeCommand('revealInExplorer', uri);
    else await this.open(uri);
  }

  open(/** @type {vscode.Uri} */ uri) {
    const column = this.panel.viewColumn;
    return host.isMarkdown(uri.fsPath) ? vscode.commands.executeCommand('vscode.openWith', uri, VIEW, column) : vscode.commands.executeCommand('vscode.open', uri, column);
  }

  /** The source at the line on top of the page: in the editor already showing it, else here. */
  async openSource(/** @type {number} */ line) {
    const shown = vscode.window.visibleTextEditors.find((e) => e.document === this.doc && e.viewColumn);
    const at = new vscode.Position(Math.max(0, (line || 1) - 1), 0);
    await vscode.window.showTextDocument(this.doc, { viewColumn: shown?.viewColumn ?? this.panel.viewColumn, selection: new vscode.Range(at, at) });
  }

  /** The page shows untrusted Markdown: nothing it sends names a file this side hasn't checked. */
  async receive(/** @type {string} */ raw) {
    const { kind, data } = JSON.parse(raw);
    switch (kind) {
      case 'ready': // also after VS Code re-creates the page (a tab moved to another window)
        this.ready = true;
        this.sent = this.doc.getText();
        this.send({ type: 'lang', lang });
        this.sendSettings();
        this.load({ focus: true, baseline: this.baseline, notes: this.store.load(this.path, '.notes.json'), seen: this.store.load(this.path, '.seen.json') });
        void this.comments.publish(this.path);
        return this.listRevisions();
      case 'review-read':
        this.baseline = this.sent;
        return this.store.markRead(this.path, this.sent);
      case 'notes-save':
        this.store.saveList(this.path, '.notes.json', JSON.parse(data).notes);
        await this.comments.publish(this.path);
        return this.comments.mention(this.path, this.panel);
      case 'seen-save': return this.store.saveList(this.path, '.seen.json', JSON.parse(data).seen);
      case 'git-show': return this.gitText(JSON.parse(data).id);
      case 'image': return this.image(JSON.parse(data));
      case 'transclude': return this.transclude(JSON.parse(data));
      case 'doc-link': return this.openLink(data);
      case 'wiki-link': {
        const target = await this.wiki(path.dirname(this.path), data);
        if (target) await this.open(vscode.Uri.file(target));
        return;
      }
      case 'link-clicked':
        if (/^(https?|mailto):/i.test(data)) await vscode.env.openExternal(vscode.Uri.parse(data, true));
        return;
      case 'copy-text': return vscode.env.clipboard.writeText(data);
      case 'open-in-editor': return this.openSource(Number(data));
      case 'settings-save':
        await this.context.globalState.update('reading', { ...JSON.parse(data), editing: false });
        for (const r of readers) if (r !== this) r.sendSettings();
        return;
      case 'image-load':
        if (!this.blocked.has(data)) return;
        allowedImages.add(data);
        return this.send({ type: 'image-retry' });
      case 'image-trust': {
        if (!this.blocked.has(data)) return;
        const folder = path.dirname(data);
        const yes = t('Trust');
        if (await vscode.window.showWarningMessage(t('Trust this folder?'), { modal: true, detail: folder }, yes) !== yes) return;
        trustedFolders.add(folder);
        return this.send({ type: 'image-retry' });
      }
      case 'error': return this.log.error(String(data).slice(0, 4000));
    }
  }
}

/** The engine's own index.html, with its files' addresses, the policy and the shim put in. */
function page(/** @type {vscode.Webview} */ webview, /** @type {vscode.Uri} */ dir, /** @type {vscode.Uri} */ media) {
  const uri = (/** @type {vscode.Uri} */ base, /** @type {string} */ file) => webview.asWebviewUri(vscode.Uri.joinPath(base, file)).toString();
  const own = webview.cspSource;
  const csp = `default-src 'none'; script-src ${own}; style-src ${own} 'unsafe-inline'; font-src ${own}; img-src ${own} data:; base-uri 'none'; form-action 'none'`;
  return fs.readFileSync(vscode.Uri.joinPath(dir, 'index.html').fsPath, 'utf8')
    .replace(/(http-equiv="Content-Security-Policy"\s+content=)"[^"]*"/, (_, head) => `${head}"${csp}"`)
    .replace(/(src|href)="\.\/(assets\/[^"]+)"/g, (_, attr, file) => `${attr}="${uri(dir, file)}"`)
    .replace('</head>', () => `<link rel="stylesheet" href="${uri(media, 'shim.css')}"></head>`)
    .replace('_framework/hybridwebview.js', () => uri(media, 'shim.js'));
}

/** @param {vscode.ExtensionContext} context */
exports.activate = (context) => {
  if (lang !== 'en') words = JSON.parse(fs.readFileSync(path.join(context.extensionPath, 'webview', 'i18n', `${lang}.json`), 'utf8'));
  const store = new host.ReviewStore(path.join(context.globalStorageUri.fsPath, 'review'));
  const comments = new Comments(context, store);
  const log = vscode.window.createOutputChannel('SuzuriMD', { log: true });
  const front = (/** @type {(r: Reader) => void} */ run) => () => { for (const r of readers) if (r.panel.active) run(r); };
  context.subscriptions.push(
    log,
    vscode.window.registerCustomEditorProvider(VIEW, { resolveCustomTextEditor: (doc, panel) => { new Reader(context, store, comments, log, doc, panel); } },
      { webviewOptions: { retainContextWhenHidden: true } }), // the review, the place and the versions seen live in the page
    vscode.commands.registerCommand('suzurimd.open', (/** @type {vscode.Uri | undefined} */ uri = vscode.window.activeTextEditor?.document.uri) =>
      uri && vscode.commands.executeCommand('vscode.openWith', uri, VIEW, vscode.ViewColumn.Beside)),
    vscode.commands.registerCommand('suzurimd.source', front((r) => r.send({ type: 'editor' }))),
    vscode.commands.registerCommand('suzurimd.settings', front((r) => r.sendSettings(true))),
    vscode.commands.registerCommand('suzurimd.math', front((r) => r.send({ type: 'math-toggle' }))),
    vscode.commands.registerCommand('suzurimd.mention', front((r) => r.comments.mention(r.path, r.panel, true))),
    vscode.commands.registerCommand('suzurimd.shortcuts', front((r) => r.send({ type: 'help' }))),
  );
};

/** VS Code closes: what is on screen has been read. */
exports.deactivate = () => { for (const r of readers) if (r.visible) r.leave(); };
