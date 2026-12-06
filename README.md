# mercurius-ui

**English** | [Русский](README.ru.md) | [中文](README.cn.md)

Shared Vue 3 + Nuxt UI components and logic of the [Mercurius](https://github.com/opencck/mercurius) clients: the
desktop client and the web app. No transport inside — each application brings its own connection and passes data and
callbacks to the components.

## What is inside

- **Logic:** `parseServerFrame` (frames of the agent, every field checked), `applyFrame`, `sent`, `notSent` (the
  private chat), `t`, `addWords`, `useLang` (words in English, Russian and Chinese).
- **Components:** `AppShell`, `SignIn`, `ChatView`, `ChatList`, `ProjectList`. Text from the agent is always shown as
  text, never as markup.
- **Theme:** `@opencck/mercurius-ui/theme.css` — the design system of [DESIGN.md](DESIGN.md) (dark by default, light
  on request), fonts bundled: the clients load nothing from other sites.

## Use

```
npm install github:opencck/mercurius-ui#<commit>
```

The package ships its sources (TypeScript and `.vue`); the application builds them with its Vite and the Nuxt UI
plugin, configured with the Mercurius colors:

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

## Develop

```
npm ci
npm run storybook   # every component with its stories
npm run check       # types, ESLint, tests, Storybook build
```

## License

MIT — see [LICENSE](LICENSE).
