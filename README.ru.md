# mercurius-ui

[English](README.md) | **Русский** | [中文](README.cn.md)

Общие компоненты Vue 3 + Nuxt UI и логика клиентов [Меркуриуса (Меркурия)](https://github.com/opencck/mercurius): клиента для
рабочего стола и веб-приложения. Транспорта внутри нет — каждое приложение приносит своё соединение и передаёт
компонентам данные и обработчики.

## Что внутри

- **Логика:** `parseServerFrame` (кадры агента, каждое поле проверено), `applyFrame`, `sent`, `notSent` (личный
  чат), `t`, `addWords`, `useLang` (слова на английском, русском и китайском).
- **Настройки:** `createSettings`, `provideSettings`, `useSettings` — язык (по умолчанию английский), тема (по
  умолчанию тёмная) и вид при запуске (по умолчанию «чат»); запоминаются на устройстве через хранилище `{get, set}`
  (по умолчанию `localStorage`) и применяются при старте, до входа.
- **Рендер:** `MessageText` и `provideRender` — Markdown ответа рисуется компонентами: никакого HTML из ответа, ссылки
  только `http(s)` и открываются через `openLink` приложения (оно спрашивает), картинки — только если `resolveImage`
  приложения узнал файл, подсветка кода без `eval`; при потоке заново строится и рисуется только последний блок.
- **Компоненты:** `AppShell` (шапка с переключателем «чат»/«консоль» и меню настроек, в том числе на экране входа),
  `SettingsMenu`, `SettingsPanel`, `ViewSwitch`, `SignIn`, `LinkConfirm`. Текст агента никогда не показывается
  разметкой.
- **Вид «чат»:** `ChatScreen` — боковая панель проектов и чатов (поиск, новый чат, закреплённые, архив,
  непрочитанное) и открытый чат (шапка, лента с ответами, свёрнутыми шагами инструментов, файлами и карточками; ввод
  с командами по `/`, вложениями и черновиком на чат) или страница проекта. Логика под ним —
  `@opencck/mercurius-ui/app`: `createSession`, `createImages`, `createDrafts`.
- **Тема:** `@opencck/mercurius-ui/theme.css` — дизайн-система из [DESIGN.md](DESIGN.md) (по умолчанию тёмная,
  светлая — по выбору), шрифты в пакете: клиенты ничего не грузят с других сайтов.

## Подключение

```
npm install github:opencck/mercurius-ui#<коммит>
```

Пакет поставляет исходники (TypeScript и `.vue`); приложение собирает их своим Vite с плагином Nuxt UI, настроенным
на цвета Меркуриуса:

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

Поставьте `class="dark"` на `<html>`, чтобы первая отрисовка уже была в теме по умолчанию; `createSettings()` затем
применит сохранённый выбор.

## Разработка

```
npm ci
npm run storybook   # все компоненты с историями
npm run check       # типы, ESLint, тесты, сборка Storybook
```

## Лицензия

MIT — см. [LICENSE](LICENSE).
