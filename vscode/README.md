# SuzuriMD for VS Code

**English** · [繁體中文](https://github.com/WWW5911/SuzuriMD/blob/main/vscode/README.zh-TW.md) · [简体中文](https://github.com/WWW5911/SuzuriMD/blob/main/vscode/README.zh-CN.md)

A Markdown reader that marks what changed. When an AI agent, another person or a commit edits a document, the changed
words are marked where they are. Comment on a passage, and Claude Code in the terminal gets the comment.

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/claude.gif" alt="Two passages get a comment; the comments appear in the prompt of Claude Code in the terminal; after "I left comments, fix them" Claude edits the file and the reader marks both changes" width="100%"></p>

## Install and open

1. In VS Code (1.93 or later), search for **SuzuriMD** in the Extensions view and install it, or use the
   [Marketplace page](https://marketplace.visualstudio.com/items?itemName=Astria1108.suzurimd).
2. Right-click a `.md` file and choose **Open with SuzuriMD**, or use the button at the top right of a Markdown editor.

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/open.png" alt="The menu of plan.md in the Explorer, with Open with SuzuriMD" width="55%"></p>

To make it the default for Markdown, add this to your settings:

```json
"workbench.editorAssociations": { "*.md": "suzurimd.reader" }
```

## Comments that reach Claude Code

You need the Claude Code extension, and `claude` running in the VS Code terminal.

1. Select some text and press **Comment** (or Ctrl+Shift+A). Leave as many comments as you like. Each is on the
   lines you selected; click it to edit it.
2. They are attached to Claude's prompt as `@…`, once for all of them.
3. Type "I left comments, fix them" and send.

A comment is done when the lines it is on change: it is then shown as *(changed)* and not sent again. If Claude adds
text next to them and leaves them as they were, the comment stays open; delete it with ×.

| If | Then |
|---|---|
| Claude was not running yet, or you used `/clear` | Choose **Attach Comments to Claude's Prompt** in the reader's `…` menu |
| A Claude Code chat panel is showing | The comments go there, not to the terminal |
| You use another agent | **Copy as prompt** copies the comments with their lines |

Open comments are also listed in **Problems** and underlined in the source, where other extensions can read them.

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/problems.png" alt="Two comments in the Problems panel, underlined in the source on the left and marked in the margin of the reader on the right" width="100%"></p>

## Review what changed

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/review.gif" alt="An agent edits plan.md: changed words are marked, a moved paragraph is shown as moved, the configuration shows +1 −1. F7 steps through the changes, Space marks them as seen, then Only changes and Side by side" width="100%"></p>

- Added words are underlined and removed words are struck through. Chinese and Japanese are compared per character, code
  per line. A moved paragraph is shown as moved.
- **F7 / Shift+F7:** next / previous change. **Space:** mark it as seen.
- **Only changes** (Ctrl+Shift+H) hides the rest. **Side by side** shows the old and new text in two columns.
- Changes count from what you last read, also when VS Code was closed in between. **Mark as read** starts a new review.
- **Compare with** switches to the previous write, an earlier version, the last commit or another branch.

## Beside the source

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/beside.png" alt="plan.md open as text on the left with unsaved edits, and in the reader on the right with the same edits marked" width="100%"></p>

The reader follows what you type, before you save. **Open Source at This Place** (top right) opens the text at the line
you are reading.

## Math, diagrams, Chinese and Japanese

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/rendering.png" alt="A page with a formula, a Mermaid flowchart, a note in mixed Chinese and English, and a table, in the light theme" width="100%"></p>

LaTeX math (KaTeX, or MathJax for exact layout), Mermaid, alerts, footnotes, Obsidian wikilinks and embeds, and spacing
between Chinese / Japanese and Latin text. Light and dark follow the VS Code theme. Fonts, sizes and width are in
**Reading Settings…** (the `…` menu); **Ctrl+/** lists the shortcuts.

## Privacy and files

- The reader makes no network connections. Comments attached to Claude's prompt are sent with it, by Claude Code.
- It never writes your Markdown. Comments and reading history are kept in VS Code's storage on this machine.
- Images inside the repository (or workspace folder) are shown. One from elsewhere on the disk asks first; the answer
  lasts until VS Code closes. Images from the web or a network share are never loaded.

## Compared with the desktop app

| | VS Code | [Desktop](https://github.com/WWW5911/SuzuriMD/blob/main/README.md) |
|---|:---:|:---:|
| Marked changes, review, git compare | ✓ | ✓ |
| Comments attached to Claude Code's prompt | ✓ | |
| Comments copied as a prompt | ✓ | ✓ |
| Take one change back, edit in place | | ✓ |
| List of other changed files, backlinks | | ✓ |
| PDF, Word and HTML export | | ✓ |

Comments and reading history are not shared between the two. VS Code keeps its own shortcuts (Ctrl+E, Ctrl+Shift+F,
Ctrl+W …). Tested on Windows only.

## Build

`npm ci` then `npm run package` in this folder (Node 22 or later) tests, builds `../engine` and writes the `.vsix`.

To release: set the version in `package.json` (`npm version <x.y.z> --no-git-tag-version`), add its section to
`CHANGELOG.md`, commit, and push the tag `extension-<x.y.z>`. GitHub Actions tests, packages and publishes it on the
VS Code Marketplace.
