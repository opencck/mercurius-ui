# mercurius-ui

[English](README.md) | [Русский](README.ru.md) | **中文**

[Mercurius](https://github.com/opencck/mercurius) 客户端（桌面客户端和网页应用）共享的 Vue 3 + Nuxt UI 组件与逻辑。库内不包含传输层——每个应用自带连接，并把数据和回调传给组件。

## 包含内容

- **逻辑：** `parseServerFrame`（智能体的帧，逐字段检查）、`applyFrame`、`sent`、`notSent`（私聊）、`t`、`addWords`、`useLang`（英文、俄文和中文文字）。
- **设置：** `createSettings`、`provideSettings`、`useSettings`——语言（默认英文）、主题（默认深色，另有黑色和浅色）、控制台和代码的配色（默认随主题）以及上次的视图，通过 `{get, set}` 存储（默认 `localStorage`）保存在设备上，并在启动时、登录之前应用。
- **渲染：** `MessageText` 和 `provideRender`——回答的 Markdown 以组件绘制：不使用回答中的任何 HTML；链接只允许 `http(s)`，并通过应用的 `openLink` 打开（由它先询问）；图片只有在应用的 `resolveImage` 识别出文件时才显示；代码高亮不使用 `eval`；流式回答只重新构建和绘制最后一个块。
- **组件：** `AppShell`（带聊天/控制台切换和设置菜单的顶栏，登录界面也有）、`SettingsMenu`、`SettingsPanel`、`ViewSwitch`、`SignIn`、`LinkConfirm`。智能体的文本从不作为标记渲染。
- **聊天视图：** `ChatScreen` —— 项目和聊天的侧边栏（搜索、新聊天、置顶、归档、未读）以及打开的聊天（顶栏、带回复的消息流、折叠的工具步骤、文件和卡片；支持 `/` 命令、附件和每个聊天草稿的输入框）或项目页面。其下的逻辑位于 `@opencck/mercurius-ui/app`：`createSession`、`createImages`、`createDrafts`。
- **控制台视图：** `ConsoleScreen` —— 项目的聊天以平铺控制台显示：步骤成行，带结果和差异；安静的步骤折叠为计数；代码由 Shiki 着色。
- **查看面板：** `ViewerPanel`、`createViewer` —— 在两种视图中完整显示运行的步骤、差异、代码、图片、声音、视频或文本；`startRun` 按编号打开一次运行。
- **文件浏览器：** 两种视图中的文件面板及其标签页 —— 带 git 状态的目录树、带编辑器的文件（[mercurius-editor](https://github.com/opencck/mercurius-editor)）、更改、历史、分支、每行的作者和操作。
- **主题：** `@opencck/mercurius-ui/theme.css`——[DESIGN.md](DESIGN.md) 中的设计系统（默认深色，可选黑色和浅色），字体已打包：客户端不从其他网站加载任何内容。

## 使用

```
npm install github:opencck/mercurius-ui#<提交>
```

包中提供源代码（TypeScript 和 `.vue`）；应用使用自己的 Vite 和 Nuxt UI 插件构建它们，并配置 Mercurius 的颜色：

```ts
// vite.config.ts
ui({ router: false, ui: { colors: { primary: 'mercury', secondary: 'gold', neutral: 'slate' } } })
```

```css
/* main.css */
@import "tailwindcss";
@import "@nuxt/ui";
@import "@opencck/mercurius-ui/theme.css";
@source "../node_modules/@opencck/mercurius-ui/src";
```

在 `<html>` 上加 `class="dark"`，让首次绘制就使用默认主题；随后 `createSettings()` 会应用已保存的选择。

## 开发

```
npm ci
npm run storybook   # 所有组件及其故事
npm run check       # 类型、ESLint、测试、Storybook 构建
```

## 许可证

MIT——见 [LICENSE](LICENSE)。
