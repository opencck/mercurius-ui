# mercurius-ui

**English** | [Русский](README.ru.md) | [中文](README.cn.md)

Shared Vue 3 + Nuxt UI components and logic of the [Mercurius](https://github.com/opencck/mercurius) clients: the
desktop client and the web app. No transport inside — each application brings its own connection and passes data and
callbacks to the components.

## What is inside

- **Logic:** `parseServerFrame` (frames of the agent, every field checked), `applyFrame`, `sent`, `notSent` (the
  private chat), `t`, `addWords`, `useLang` (words in English, Russian and Chinese).
- **Settings:** `createSettings`, `provideSettings`, `useSettings` — language (English by default), theme (dark by
  default, black, light), palette of the console and code (of the theme by default) and the last view, remembered on the device through a `{get, set}` storage
  (`localStorage` by default) and applied at start, before sign-in.
- **Render:** `MessageText` and `provideRender` — Markdown of an answer drawn as components: no HTML from the answer,
  links only `http(s)` and opened through the application's `openLink` (which asks first), images only when the
  application's `resolveImage` knows the file, code highlighted without `eval`; a streaming answer builds and draws
  again only its last block.
- **Components:** `AppShell` (header with the chat/console switch and the settings menu, also on the sign-in screen),
  `SettingsMenu`, `SettingsPanel`, `ViewSwitch`, `SignIn`, `LinkConfirm`. Text from the agent is never shown as
  markup.
- **Chat view:** `ChatScreen` — a sidebar of projects and chats (search, new chat, pinned, archive, unread) and the
  open chat (header, feed with replies, folded tool steps, files and cards; input with `/` commands, attachments and a
  draft per chat) or the page of a project. The logic under it — `@opencck/mercurius-ui/app`: `createSession`,
  `createImages`, `createDrafts`.
- **Console view:** `ConsoleScreen` — the chats of a project as tiled consoles: steps as lines with their outcome and
  diff, quiet steps folded into a count, code coloured by Shiki.
- **Viewer panel:** `ViewerPanel`, `createViewer` — steps of a run, diff, code, a picture, sound, video or text whole, in
  both views; `startRun` opens a run by its number.
- **Explorer:** the panel of files and its tabs in both views — the tree with the state of git, a file with the editor
  ([mercurius-editor](https://github.com/opencck/mercurius-editor)), changes, history, branches, authors of lines, deeds.
- **Theme:** `@opencck/mercurius-ui/theme.css` — the design system of [DESIGN.md](DESIGN.md) (dark by default, black
  and light on request), fonts bundled: the clients load nothing from other sites.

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

Put `class="dark"` on `<html>` so the first paint is already in the default theme; `createSettings()` then applies
the stored choice.

## Develop

```
npm ci
npm run storybook   # every component with its stories
npm run check       # types, ESLint, tests, Storybook build
```

## License

MIT — see [LICENSE](LICENSE).
