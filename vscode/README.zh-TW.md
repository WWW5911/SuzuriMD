# SuzuriMD for VS Code

[English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md)

會標出「改了哪裡」的 Markdown 閱讀器。AI、其他人或 commit 改了文件，變更的字就直接標在原處。在段落上留言，終端機裡的
Claude Code 就收得到。

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/claude.gif" alt="在兩個段落留言，留言出現在終端機 Claude Code 的輸入框；送出「I left comments, fix them」後，Claude 修改檔案，閱讀器標出兩處變更" width="100%"></p>

*動畫與截圖為英文介面。擴充功能會跟隨 VS Code 的顯示語言。*

## 安裝與開啟

1. 在 VS Code（1.93 以上）的擴充功能檢視搜尋 **SuzuriMD** 並安裝，或從 [Marketplace 頁面](https://marketplace.visualstudio.com/items?itemName=Astria1108.suzurimd) 安裝。
2. 對 `.md` 檔按右鍵選「以 SuzuriMD 開啟」，或按 Markdown 編輯器右上角的按鈕。

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/open.png" alt="檔案總管中 plan.md 的右鍵選單，內有 Open with SuzuriMD" width="55%"></p>

想預設用它開啟 Markdown，在設定加入：

```json
"workbench.editorAssociations": { "*.md": "suzurimd.reader" }
```

## 留言直接交給 Claude Code

需要安裝 Claude Code 擴充功能，並在 VS Code 終端機開著 `claude`。

1. 選取文字，按 **留言** 按鈕（或 Ctrl+Shift+A）留言，要留幾則都可以。留言只對應選取的那幾行，點一下就能編輯。
2. 留言會以 `@…` 附到 Claude 的輸入框，多則只附一次。
3. 打「我註解了，改一下」送出。

留言所在的那幾行一有變更，就算處理完：會標示為已變更，不再送出。如果 Claude 只在旁邊加字、沒動那幾行，留言會繼續留著，按 ×
刪除即可。

| 情況 | 做法 |
|---|---|
| 留言時還沒開 `claude`，或用過 `/clear` | 在閱讀器的 `…` 選單選「把註解附到 Claude 的輸入框」 |
| Claude Code 的聊天面板正開著 | 留言會附到面板，不會進終端機 |
| 用的是其他 AI | 按 **複製為提示詞**，複製留言與行號再貼上 |

未處理的留言也會列在「問題」面板，並在原始檔加上底線，其他擴充功能也讀得到。

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/problems.png" alt="「問題」面板列出兩則留言，左側原始檔加上底線，右側閱讀器在邊緣標出" width="100%"></p>

## 審閱變更

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/review.gif" alt="AI 修改 plan.md：變更的字被標出、移動的段落標示為移動、設定顯示 +1 −1。以 F7 逐項跳、空白鍵標為已看，再切換只看變更與並排" width="100%"></p>

- 新增的字加底線，刪除的字加刪除線。中文、日文逐字比對，程式碼逐行比對，移動的段落會標示為移動。
- **F7 / Shift+F7：** 下一個／上一個變更。**空白鍵：** 標為已看。
- **只看變更**（Ctrl+Shift+H）只留下變更。**並排比較** 用兩欄對照新舊內容。
- 變更從你上次讀到的版本算起，VS Code 關閉期間的修改也算。**標為已讀** 會開始新一輪審閱。
- **比較對象：** 可改成跟上一次寫入、更早的版本、上次 commit 或別的 branch 比較。

## 和原始檔並排

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/beside.png" alt="左側以文字開啟 plan.md 並有未存檔的修改，右側閱讀器標出同樣的修改" width="100%"></p>

你打字時閱讀器就會跟著更新，不必先存檔。右上角的「開啟此處的原始碼」會跳到你正在讀的那一行。

## 數學、圖表、中文與日文

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/rendering.png" alt="淺色主題下的頁面：公式、Mermaid 流程圖、中英混排的提示區塊與表格" width="100%"></p>

支援 LaTeX 數學（KaTeX，或排版更精確的 MathJax）、Mermaid、提示區塊、註腳、Obsidian 的 wikilink 與嵌入，並在中日文與英數之間
自動加間距。深淺色跟隨 VS Code 主題。字型、字級與寬度在 `…` 選單的「閱讀設定…」裡；按 **Ctrl+/** 可列出快捷鍵。

## 隱私與檔案

- 閱讀器不建立網路連線。附到 Claude 輸入框的留言，會由 Claude Code 隨訊息送出。
- 絕不寫入你的 Markdown 檔。留言與閱讀紀錄存在這台電腦的 VS Code 儲存區。
- repo（或工作區資料夾）內的圖片會直接顯示；磁碟其他位置的圖片會先詢問，同意的效力到 VS Code 關閉為止。網路圖片與網路共用資料夾的
  圖片一律不載入。

## 和桌面版的差別

| | VS Code | [桌面版](../README.zh-TW.md) |
|---|:---:|:---:|
| 標出變更、審閱、git 比較 | ✓ | ✓ |
| 留言自動附到 Claude Code 的輸入框 | ✓ | |
| 留言複製成 prompt | ✓ | ✓ |
| 還原單一變更、就地編輯 | | ✓ |
| 列出其他被改的檔案、反向連結 | | ✓ |
| 匯出 PDF、Word、HTML | | ✓ |

兩邊的留言與閱讀紀錄不互通。VS Code 保留自己的快捷鍵（Ctrl+E、Ctrl+Shift+F、Ctrl+W…）。目前只在 Windows 測試過。
