# mercurius-ui

[English](README.md) | [Русский](README.ru.md) | **中文**

[Mercurius](https://github.com/opencck/mercurius) 客户端（桌面客户端和网页应用）共享的 Vue 3 + Nuxt UI 组件与逻辑。库内不包含传输层——每个应用自带连接，并把数据和回调传给组件。

## 包含内容

- **逻辑：** `parseServerFrame`（智能体的帧，逐字段检查）、`applyFrame`、`sent`、`notSent`（私聊）、`t`、`addWords`、`useLang`（英文、俄文和中文文字）。
- **组件：** `AppShell`、`SignIn`、`ChatView`、`ChatList`、`ProjectList`。智能体的文本始终以纯文本显示，从不作为标记渲染。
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

## 开发

```
npm ci
npm run storybook   # 所有组件及其故事
npm run check       # 类型、ESLint、测试、Storybook 构建
```

## 许可证

MIT——见 [LICENSE](LICENSE)。
