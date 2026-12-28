# SuzuriMD for VS Code

A Markdown reader that marks what changed. Keep a document open beside your work; when an AI agent, another person or a
commit edits the file, the changed words are marked where they are, and the scroll position stays put. It also renders
math, Mermaid diagrams and Chinese / Japanese text. It makes no network connections.

**Open it:** right-click a `.md` file and choose **Open with SuzuriMD**, or use the button at the top right of a Markdown
editor. To make it the default, add `"workbench.editorAssociations": { "*.md": "suzurimd.reader" }` to your settings.

## Review

- **F7 / Shift+F7:** next / previous change. **Space:** mark it as seen.
- **Ctrl+Shift+H:** only the changes. **Side by side** and **Mark as read** are on the bar at the bottom.
- Changes count from what you last read, or from the previous write, an earlier version, a commit or another branch
  (**Compare with**, in the panel on the right).
- **Ctrl+Shift+A:** comment on the selection. **Copy as prompt** copies the comments with their lines for an agent.
- **Ctrl+/** lists the other shortcuts. VS Code keeps its own (Ctrl+E, Ctrl+Shift+F, Ctrl+W …).

## Comments and your AI agent

With the Claude Code extension installed and `claude` running in the VS Code terminal, a comment you save is attached to
its prompt as `@…`. Leave as many as you like, then type "I left comments, fix them" and send. A comment whose text has
been changed counts as done and is not sent again. Nothing is attached if Claude was not running yet, or after `/clear`:
use **Attach Comments to Claude's Prompt** in the reader's `…` menu. If a Claude Code chat panel is showing, the
comments go there instead.

Comments not yet done are also listed in **Problems**, where other extensions and agents can read them.

## Not here

The reader never writes your file: edit it in VS Code (**Open Source at This Place**, top right). PDF / Word / HTML export,
related files and backlinks are in the [desktop app](https://github.com/WWW5911/SuzuriMD). Reading history and comments
are kept in VS Code's storage on this machine, apart from the desktop app's.

## Images

Images inside the repository (or workspace folder) are shown. One from elsewhere on the disk asks first; the answer lasts
until VS Code closes. Images from the web or a network share are never loaded.

## Build

`npm ci` then `npm run package` in this folder (Node 22 or later) tests, builds `../engine` and writes the `.vsix`.
