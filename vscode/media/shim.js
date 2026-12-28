// @ts-nocheck — runs in the web view, before the engine.
// Stands in for the desktop app's web view host, so the engine runs here unchanged: the message channel (MAUI's
// HybridWebView), local images (WebView2's request filter), the colour scheme and the keys VS Code keeps for itself.
(() => {
  const vscode = acquireVsCodeApi();
  const post = (kind, data) => vscode.postMessage(JSON.stringify({ kind, data }));

  // VS Code's own web view styles colour code, quotes, links and keys for ITS theme; the page's may be the opposite one
  // (Settings > Appearance), and then they can't be read. The engine brings all of its styles.
  document.getElementById('_defaultStyles')?.remove();

  // --- Colour scheme: VS Code's theme (or Settings > Appearance), not the operating system's. ---
  const DARK = '(prefers-color-scheme: dark)';
  let appearance = 'follow';
  const isDark = () => (appearance !== 'follow' ? appearance === 'dark'
    : document.body.matches('.vscode-dark, .vscode-high-contrast:not(.vscode-high-contrast-light)'));
  const scheme = new EventTarget();
  Object.defineProperty(scheme, 'matches', { get: isDark });
  const matchMedia = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q === DARK ? scheme : matchMedia(q));
  const written = new WeakMap(); // media rule → its condition as written
  let was;
  function paintScheme() {
    const dark = isDark();
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; } // not loaded yet: its load event comes back here
      for (const rule of rules) {
        if (!(rule instanceof CSSMediaRule)) continue;
        const media = written.get(rule) ?? rule.media.mediaText;
        if (!media.includes(DARK)) continue;
        written.set(rule, media);
        rule.media.mediaText = media.replaceAll(DARK, dark ? '(min-width: 0px)' : '(max-width: 0px)');
      }
    }
    if (was !== dark && was !== undefined) scheme.dispatchEvent(new Event('change'));
    was = dark;
  }
  new MutationObserver(paintScheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(paintScheme).observe(document.head, { childList: true, subtree: true }); // Settings > Style
  document.addEventListener('load', (e) => { if (e.target.matches?.('link')) paintScheme(); }, true);
  paintScheme();

  // --- Keys. VS Code sees every key that reaches the window. Its own chords are not for the engine; one the engine
  // used is not for VS Code. ---
  const VSCODE = new Set(['ctrl+o', 'ctrl+w', 'ctrl+tab', 'ctrl+shift+tab', 'ctrl+pagedown', 'ctrl+pageup', 'ctrl+e', 'ctrl+p', 'ctrl+s',
    'ctrl+shift+e', 'ctrl+shift+f', 'ctrl+shift+m', 'ctrl+shift+w', 'ctrl+=', 'ctrl++', 'ctrl+shift++', 'ctrl+-', 'ctrl+0', 'f1', 'f2', 'ctrl+z', 'ctrl+y', 'ctrl+f7']);
  const chord = (e) => (e.ctrlKey ? 'ctrl+' : '') + (e.shiftKey ? 'shift+' : '') + String(e.key).toLowerCase();
  const wrapped = new WeakMap();
  const { addEventListener, removeEventListener } = document;
  document.addEventListener = function (type, fn, options) {
    if (type === 'keydown' && typeof fn === 'function') {
      if (!wrapped.has(fn)) wrapped.set(fn, (e) => {
        if (VSCODE.has(chord(e))) return;
        fn.call(document, e);
        if (e.defaultPrevented) e.stopPropagation();
      });
      return addEventListener.call(this, type, wrapped.get(fn), options);
    }
    return addEventListener.call(this, type, fn, options);
  };
  document.removeEventListener = function (type, fn, options) {
    return removeEventListener.call(this, type, (type === 'keydown' && wrapped.get(fn)) || fn, options);
  };

  // --- Local images: the engine points them at the desktop host's image server; here the extension reads them. ---
  const LOCAL = 'https://mdv-local.example/i?';
  const waiting = new Map(); // id → { img, src }
  const pending = new WeakSet(); // no answer yet: its load error means nothing
  let nextId = 1;
  function fetchImage(img) {
    if (!img.src.startsWith(LOCAL)) return;
    pending.add(img);
    waiting.set(nextId, { img, src: img.src });
    post('image', JSON.stringify({ id: nextId++, src: img.src }));
  }
  function gotImage({ id, data }) {
    const { img, src } = waiting.get(id) ?? {};
    waiting.delete(id);
    if (!img || img.src !== src) return; // asked again meanwhile
    pending.delete(img);
    if (data) img.src = data;
    else img.dispatchEvent(new Event('error')); // the engine says what's missing
  }
  window.addEventListener('error', (e) => { if (pending.has(e.target)) e.stopImmediatePropagation(); }, true);

  // The shortcut list (Ctrl+/) without the desktop app's rows.
  function trimHelp(dialog) {
    for (const dt of dialog.querySelectorAll('dl:not(.marks) dt')) {
      const keys = [...dt.querySelectorAll('kbd')].map((k) => k.textContent.toLowerCase());
      if (!VSCODE.has(keys[0]) && keys[0] !== 'esc' || keys.includes('ctrl+/')) continue;
      dt.nextElementSibling.remove();
      dt.remove();
    }
    for (const dl of dialog.querySelectorAll('dl:empty')) { dl.previousElementSibling.remove(); dl.remove(); }
  }

  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') { fetchImage(r.target); continue; }
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches('img')) fetchImage(n);
        else for (const img of n.querySelectorAll('img')) fetchImage(img);
        if (n.matches('dialog.shortcuts')) trimHelp(n);
        const follow = n.matches('dialog.settings') && n.querySelector('input[name="appearance"][value="follow"] + span');
        if (follow) follow.textContent = 'VS Code'; // not "Follow Windows"
      }
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  // --- The message channel. ---
  const readAppearance = (settings) => { appearance = settings?.appearance ?? 'follow'; paintScheme(); };
  window.HybridWebView = {
    SendRawMessage(raw) {
      const m = JSON.parse(raw);
      if (m.kind === 'settings-save') readAppearance(JSON.parse(m.data));
      vscode.postMessage(raw);
    },
  };
  window.addEventListener('message', ({ data }) => {
    if (typeof data?.type !== 'string') return;
    if (data.type === 'image') return gotImage(data);
    if (data.type === 'settings') readAppearance(data.settings);
    window.dispatchEvent(new CustomEvent('HybridWebViewMessageReceived', { detail: { message: JSON.stringify(data) } }));
    if (data.type === 'lang') { // Ctrl+Shift+F is VS Code's search here
      const b = document.querySelector('.toggle-related');
      if (b) b.title = b.title.replace(/\s*[(（]Ctrl\+Shift\+F[)）]/, '');
    }
  });
})();
