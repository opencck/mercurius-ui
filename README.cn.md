# mercurius-ui

[English](README.md) | [Русский](README.ru.md) | **中文**

[Mercurius](https://github.com/opencck/mercurius) 客户端（桌面客户端和网页应用）共享的 Vue 3 + Nuxt UI 组件与逻辑。库内不包含传输层——每个应用自带连接，并把数据和回调传给组件。

## 包含内容

- **逻辑：** `parseServerFrame`（智能体的帧，逐字段检查）、`applyFrame`、`sent`、`notSent`（私聊）、`t`、`addWords`、`useLang`（英文、俄文和中文文字）。
- **设置：** `createSettings`、`provideSettings`、`useSettings`——语言（默认英文）、主题（默认深色）和启动时的视图（默认聊天），通过 `{get, set}` 存储（默认 `localStorage`）保存在设备上，并在启动时、登录之前应用。
- **渲染：** `MessageText` 和 `provideRender`——回答的 Markdown 以组件绘制：不使用回答中的任何 HTML；链接只允许 `http(s)`，并通过应用的 `openLink` 打开（由它先询问）；图片只有在应用的 `resolveImage` 识别出文件时才显示；代码高亮不使用 `eval`；流式回答只重新构建和绘制最后一个块。
- **组件：** `AppShell`（带聊天/控制台切换和设置菜单的顶栏，登录界面也有）、`SettingsMenu`、`SettingsPanel`、`ViewSwitch`、`SignIn`、`ChatView`、`ChatList`、`ProjectList`。智能体的文本从不作为标记渲染。
- **主题：** `@opencck/mercurius-ui/theme.css`——[DESIGN.md](DESIGN.md) 中的设计系统（默认深色，可选浅色），字体已打包：客户端不从其他网站加载任何内容。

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
