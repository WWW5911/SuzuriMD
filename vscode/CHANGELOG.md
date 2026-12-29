# Changelog: SuzuriMD for VS Code

The desktop app has its own [changelog](https://github.com/WWW5911/SuzuriMD/blob/main/CHANGELOG.md).

## 0.3.0 - 2026-12-29

- A comment is on the lines you selected, not on the whole list, table or code block around them: select line 24 and it
  says L24. Those lines are tinted, with a bar beside exactly them. Another item of the same list can change without
  touching the comment. Comments made before this version keep the range they were made with.
- Comments can be edited: click the comment in the margin or in its card, or the pencil in the panel.
- When the margin has no room for a comment, pointing at the text shows it in a card with edit and delete, instead of
  the browser's tooltip.

## 0.2.2 - 2026-12-28

- The guide now says how to install from the Marketplace. No other changes.

## 0.2.1 - 2026-12-28

- Fixed: inline code, code in tables and links, and plain text in code blocks could not be read when the VS Code theme
  was light and the reader dark, or the reverse. The reader now uses only its own colours.
- An illustrated guide in English, 繁體中文 and 简体中文.
- The publisher is now `Astria1108`. VS Code treats this as a new extension: uninstall 0.2.0 first. Comments and reading
  history from 0.2.0 are not carried over.

## 0.2.0 - 2026-12-28

- First public version: marked changes, review with F7 and Space, git compare, comments, math, Mermaid.
- A saved comment is attached to the prompt of Claude Code in the VS Code terminal.
