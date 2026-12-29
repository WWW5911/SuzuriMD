# SuzuriMD for VS Code

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文**

会标出“改了哪里”的 Markdown 阅读器。AI、其他人或 commit 改了文档，更改的字就直接标在原处。在段落上写批注，终端里的
Claude Code 就能收到。

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/claude.gif" alt="在两个段落写批注，批注出现在终端 Claude Code 的输入框；发送“I left comments, fix them”后，Claude 修改文件，阅读器标出两处更改" width="100%"></p>

*动画与截图为英文界面。扩展会跟随 VS Code 的显示语言。*

## 安装与打开

1. 在 VS Code（1.93 或更高版本）的扩展视图搜索 **SuzuriMD** 并安装，或从 [Marketplace 页面](https://marketplace.visualstudio.com/items?itemName=Astria1108.suzurimd) 安装。
2. 右键点击 `.md` 文件，选择“用 SuzuriMD 打开”，或点击 Markdown 编辑器右上角的按钮。

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/open.png" alt="资源管理器中 plan.md 的右键菜单，内有 Open with SuzuriMD" width="55%"></p>

想默认用它打开 Markdown，在设置中加入：

```json
"workbench.editorAssociations": { "*.md": "suzurimd.reader" }
```

## 批注直接交给 Claude Code

需要安装 Claude Code 扩展，并在 VS Code 终端中运行 `claude`。

1. 选中文字，点击 **批注** 按钮（或按 Ctrl+Shift+A）写批注，写几条都可以。批注只对应选中的那几行，点击即可编辑。
2. 批注会以 `@…` 附到 Claude 的输入框，多条只附一次。
3. 输入“我写了批注，改一下”并发送。

批注所在的那几行一有更改，就算处理完：会标示为已更改，不再发送。如果 Claude 只在旁边加字、没动那几行，批注会继续保留，点击 ×
删除即可。

| 情况 | 做法 |
|---|---|
| 写批注时还没运行 `claude`，或用过 `/clear` | 在阅读器的 `…` 菜单选择“把批注附到 Claude 的输入框” |
| Claude Code 的聊天面板正开着 | 批注会附到面板，不会进终端 |
| 用的是其他 AI | 点击 **复制为提示词**，复制批注与行号再粘贴 |

未处理的批注也会列在“问题”面板，并在源文件中加上下划线，其他扩展也能读到。

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/problems.png" alt="“问题”面板列出两条批注，左侧源文件加上下划线，右侧阅读器在边缘标出" width="100%"></p>

## 审阅更改

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/review.gif" alt="AI 修改 plan.md：更改的字被标出、移动的段落标示为移动、配置显示 +1 −1。用 F7 逐项跳转、空格键标为已看，再切换只看更改与并排" width="100%"></p>

- 新增的字加下划线，删除的字加删除线。中文、日文逐字比较，代码逐行比较，移动的段落会标示为移动。
- **F7 / Shift+F7：** 下一处／上一处更改。**空格键：** 标为已看。
- **只看更改**（Ctrl+Shift+H）只留下更改。**并排比较** 用两栏对照新旧内容。
- 更改从你上次读到的版本算起，VS Code 关闭期间的修改也算。**标为已读** 会开始新一轮审阅。
- **比较对象：** 可改为与上一次写入、更早的版本、上次 commit 或其他 branch 比较。

## 与源文件并排

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/beside.png" alt="左侧以文本打开 plan.md 并有未保存的修改，右侧阅读器标出同样的修改" width="100%"></p>

你输入时阅读器就会跟着更新，不必先保存。右上角的“打开此处的源代码”会跳到你正在读的那一行。

## 数学、图表、中文与日文

<p align="center"><img src="https://raw.githubusercontent.com/WWW5911/SuzuriMD/main/docs/media/vscode/rendering.png" alt="浅色主题下的页面：公式、Mermaid 流程图、中英混排的提示块与表格" width="100%"></p>

支持 LaTeX 数学（KaTeX，或排版更精确的 MathJax）、Mermaid、提示块、脚注、Obsidian 的 wikilink 与嵌入，并在中日文与英数之间
自动加间距。深浅色跟随 VS Code 主题。字体、字号与宽度在 `…` 菜单的“阅读设置…”里；按 **Ctrl+/** 可列出快捷键。

## 隐私与文件

- 阅读器不建立网络连接。附到 Claude 输入框的批注，会由 Claude Code 随消息发送。
- 绝不写入你的 Markdown 文件。批注与阅读记录存在这台电脑的 VS Code 存储区。
- 仓库（或工作区文件夹）内的图片会直接显示；磁盘其他位置的图片会先询问，同意的效力到 VS Code 关闭为止。网络图片与网络共享文件夹的
  图片一律不加载。

## 与桌面版的差别

| | VS Code | [桌面版](../README.zh-CN.md) |
|---|:---:|:---:|
| 标出更改、审阅、git 比较 | ✓ | ✓ |
| 批注自动附到 Claude Code 的输入框 | ✓ | |
| 批注复制成 prompt | ✓ | ✓ |
| 还原单处更改、就地编辑 | | ✓ |
| 列出其他被改的文件、反向链接 | | ✓ |
| 导出 PDF、Word、HTML | | ✓ |

两边的批注与阅读记录不互通。VS Code 保留自己的快捷键（Ctrl+E、Ctrl+Shift+F、Ctrl+W…）。目前只在 Windows 上测试过。
