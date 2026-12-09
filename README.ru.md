# mercurius-ui

[English](README.md) | **Русский** | [中文](README.cn.md)

Общие компоненты Vue 3 + Nuxt UI и логика клиентов [Меркуриуса (Меркурия)](https://github.com/opencck/mercurius): клиента для
рабочего стола и веб-приложения. Транспорта внутри нет — каждое приложение приносит своё соединение и передаёт
компонентам данные и обработчики.

## Что внутри

- **Логика:** `parseServerFrame` (кадры агента, каждое поле проверено), `applyFrame`, `sent`, `notSent` (личный
  чат), `t`, `addWords`, `useLang` (слова на английском, русском и китайском).
- **Компоненты:** `AppShell`, `SignIn`, `ChatView`, `ChatList`, `ProjectList`. Текст агента всегда показывается
  текстом, а не разметкой.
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

## Разработка

```
npm ci
npm run storybook   # все компоненты с историями
npm run check       # типы, ESLint, тесты, сборка Storybook
```

## Лицензия

MIT — см. [LICENSE](LICENSE).
