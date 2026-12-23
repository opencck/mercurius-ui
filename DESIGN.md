---
version: alpha
name: Mercurius
description: Visual system of Mercurius, an open-source self-hosted autonomous agent — its site mercurius.opencck.org, the desktop client and the web app. Dark-first with a light theme; night-blue ground, cyan glow for action, gold reserved for the owner's decisions, titanium for quiet text.
---

# Mercurius design system

The source of design tokens for every Mercurius interface. It lives in the root of `opencck/mercurius-ui`;
`src/theme/theme.css` of this repository implements it for the clients, `app/app.css` and `app/app.config.ts` of
`opencck/mercurius-docs` — for the site. When a token changes here, change both in the same piece of work. Brand
references: `references/images/` of `opencck/mercurius-docs`.

## Overview

Mercurius is the messenger god's winged sandal (talaria) rebuilt in titanium and carbon: speed plus engineering.
The audience is developers and technical owners who run their own servers and want an agent they control. The
tone is calm, precise and trustworthy — a tool that asks before it acts, not a hype product.

Three materials carry the identity, all taken from the owner's brand images:

- **Night** — the deep blue-black ground of the banner. The site is dark-first, with a light theme on the
  switch (Colors).
- **Glow** — the cyan light running through the sandal's circuits. It marks what the visitor can do: links,
  primary buttons, the agent's own activity.
- **Gold** — the wings. It is reserved for the owner's power: approval cards, "Allow" buttons, the approval gate in
  diagrams. Gold never decorates; if it appears, a human decision is involved.

Titanium grey is for secondary text and borders. One bold element per screen; everything around it stays quiet.

## Colors

```yaml
colors:
  primary: "#2FD0EF"
  secondary: "#D9A935"
  tertiary: "#A9B4C2"
  neutral: "#070D18"
  dark:
    surface: "#070D18"
    surface-muted: "#0B1422"
    surface-elevated: "#0F1A2B"
    surface-accented: "#15233A"
    on-surface: "#E8F1F7"
    on-surface-muted: "#C3CFDB"
    on-surface-subtle: "#8796A8"
    outline: "#3A4A60"
    outline-subtle: "#22324A"
    accent: "#2FD0EF"
    accent-hover: "#A5F0FC"
    on-accent: "#04121C"
    approve: "#D9A935"
    on-approve: "#1D1405"
    approve-text: "#EEDC9A"
    approval-surface: "#1F1D17"
    bubble-outgoing: "#12607A"
  light:
    surface: "#F6F9FC"
    surface-muted: "#EEF3F8"
    surface-elevated: "#D5E0EC"
    surface-accented: "#C3D2E2"
    on-surface: "#0B1422"
    on-surface-muted: "#33445A"
    on-surface-subtle: "#4F6075"
    outline: "#B8C6D6"
    outline-subtle: "#D6E0EA"
    accent: "#127190"
    accent-hover: "#185C75"
    on-accent: "#FFFFFF"
    approve: "#D9A935"
    on-approve: "#1D1405"
    approve-text: "#8A531D"
    approval-surface: "#FBF8EB"
    bubble-outgoing: "#CFF8FE"
```

Two themes from one palette. **Dark is the default** (the brand images are night scenes); **light** is offered by the
theme switch and follows the system preference when the visitor chose it. In the clients the choice is a setting
remembered on the device and put on the root element as the class `dark` and `data-theme` (no inline style, so a
strict CSP holds); `color-scheme` follows it.

- **primary (Glow, mercury-400 `#2FD0EF`)** — the brand cyan. In dark it is used as is (`dark.accent`). On a light
  ground it is too pale for text (2.5:1), so light uses mercury-700 `#127190` (`light.accent`, 5.5:1 on white) for
  links and buttons, with white text on it.
- **secondary (Gold, gold-400)** — owner decisions only: approval cards, Allow buttons, the approval gate. The gold
  button is the same in both themes (dark text on gold, 8.4:1); gold text uses `approve-text` — gold-200 in dark,
  gold-700 in light.
- **tertiary (Titanium)** — secondary text and quiet navigation in dark; in light its role goes to
  `light.on-surface-subtle`.
- **neutral (Night)** — the dark ground; light uses a cool paper white `#F6F9FC`, never warm cream. Elevated surfaces
  step up in blue in dark and down in blue in light: what is pointed at and what is chosen must stand out from the paper (1.25:1 at least).
- Full 50–950 scales `mercury` (around primary) and `gold` (around secondary) live in `app/app.css` as Nuxt UI
  color scales (`ui.colors.primary: 'mercury'`, `secondary: 'gold'` in `app/app.config.ts`).
- Every text pair passes WCAG AA in both themes; `on-surface-subtle` is for 14px+ metadata.

## Typography

```yaml
typography:
  headline-display:
    fontFamily: Unbounded
    fontSize: 60px
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: -0.015em
  headline-lg:
    fontFamily: Unbounded
    fontSize: 44px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Unbounded
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Onest
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
  body-lg:
    fontFamily: Onest
    fontSize: 20px
    fontWeight: 400
    lineHeight: 1.55
  body-md:
    fontFamily: Onest
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: Onest
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  label-lg:
    fontFamily: Onest
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.2
  label-md:
    fontFamily: Onest
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
  label-sm:
    fontFamily: Onest
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.2
  code-md:
    fontFamily: JetBrains Mono
    fontSize: 13.5px
    fontWeight: 400
    lineHeight: 1.75
```

- **Unbounded** for the three largest headline levels: a wide geometric face with Latin and Cyrillic, the
  engineered-titanium voice of the banner (first-screen variant A, chosen by the owner 2026-12-02).
- **Onest** for everything people read below headlines: a contemporary grotesque with full Latin and Cyrillic.
- Simplified Chinese falls back to the system CJK face (PingFang SC, Noto Sans SC) in both roles.
- **JetBrains Mono** only for commands, code, file names and settings (`docker compose up`, `APP_URL`).
- Headlines carry the personality through weight and tight tracking, not through color: never accent a single word.
- Sentence case everywhere. No all-caps labels.
- Line length under 80 characters for body text (`max-width: 34em` on hero copy).
- Units: this file uses px because the DESIGN.md format allows only px, em and rem. The site's CSS is written in
  pt (owner's rule, 1pt = 1.333px): 60px → 45pt, 16px → 12pt, 48px → 36pt. Breakpoints stay in px.

## Layout

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  2xl: 64px
  3xl: 96px
  gutter: 56px
  content-max: 1360px
  prose-max: 760px
```

- Page container: max `content-max`, side padding `gutter` on desktop, 20px on phones.
- First screen (variant A): the banner's winged sandal on the left, copy on the right in the banner's empty space.
  Dark theme — the banner is the full-bleed background; light theme — the same image in a rounded `xl` panel on the
  left, copy on paper. Below 980px the image goes on top and the copy follows.
- `body` never narrower than 320px (`min-width: 320px`); layouts are checked at 320, 480, 720, 740, 960, 980, 1024,
  1280, 1440, 1600, 1900 and wider.
- Sections are separated by `3xl`; related groups inside a section by `lg`–`xl`.
- Copy is left-aligned. Centered text only for a short closing call to action.
- Documentation pages keep Docus' three-column layout (navigation, content, table of contents); prose width
  stays near `prose-max`.

## Elevation & Depth

Depth comes from light, not shadow. In dark, surfaces step up through the blue scale (`surface` → `surface-muted` →
`surface-elevated` → `surface-accented`); in light, they step down from the paper `surface` to a cooler, darker blue. Both are outlined with
`outline-subtle`. The only glow is a soft cyan radial
light behind the product area, echoing the sandal's circuits (dark theme only; light keeps flat surfaces). No drop shadows on cards.

## Shapes

```yaml
rounded:
  none: 0px
  sm: 6px
  md: 10px
  lg: 14px
  xl: 22px
  full: 9999px
```

- `md` — buttons and inputs. `lg` — approval cards and code panels. `xl` — the chat window and large media.
- `full` — avatars and pill badges only.
- Radius grows with the size of the container: a small element inside a large one gets the smaller radius.

## Motion & Micro-interaction

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
  hero-sequence:
    duration: 600ms
    delay: 150ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
```

- One orchestrated moment: on load the hero copy and the command panel rise in once using `hero-sequence`.
  The chat exchange below the hero (task → plan → approval card → result) plays in order when it scrolls into view.
  Nothing else animates.
- Hover and press use `state-change`; menus and dialogs use `surface-enter`.
- `prefers-reduced-motion: reduce` shows the final state at once.

## Voice & Content Strategy

- Facts only from the Mercurius repository (spec: BRIEF §2, §4.3). No superlatives that cannot be checked.
- Plain verbs and the visitor's words: "Install on your server", "Read the docs", "Allow", "Deny".
- Name things by what the person gets, not by the internals: "asks before anything irreversible", not "outward
  action classifier".
- Commands are shown exactly as they run and can be copied.
- The comparison states its date and sources (spec: BRIEF §4.2).
- Errors say what happened and what to do; they do not apologise.
- Three languages: English is primary; Russian and Simplified Chinese carry the same facts, not loose
  translations.

## Components

```yaml
components:
  button-primary:
    backgroundColor: "{colors.dark.accent}"
    textColor: "{colors.dark.on-accent}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.md}"
    padding: 24px
    height: 48px
  button-primary-hover:
    backgroundColor: "{colors.dark.accent-hover}"
    textColor: "{colors.dark.on-accent}"
  button-primary-light:
    backgroundColor: "{colors.light.accent}"
    textColor: "{colors.light.on-accent}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.md}"
    padding: 24px
    height: 48px
  button-primary-light-hover:
    backgroundColor: "{colors.light.accent-hover}"
    textColor: "{colors.light.on-accent}"
  button-secondary:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.md}"
    padding: 22px
    height: 48px
  button-secondary-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.md}"
    padding: 22px
    height: 48px
  button-approve:
    backgroundColor: "{colors.dark.approve}"
    textColor: "{colors.dark.on-approve}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
    padding: 16px
    height: 40px
  button-approve-light:
    backgroundColor: "{colors.light.approve}"
    textColor: "{colors.light.on-approve}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
    padding: 16px
    height: 40px
  approval-card:
    backgroundColor: "{colors.dark.approval-surface}"
    textColor: "{colors.dark.approve-text}"
    rounded: "{rounded.lg}"
    padding: 14px
  approval-card-light:
    backgroundColor: "{colors.light.approval-surface}"
    textColor: "{colors.light.approve-text}"
    rounded: "{rounded.lg}"
    padding: 14px
  chat-bubble-incoming:
    backgroundColor: "{colors.dark.surface-accented}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: 12px
  chat-bubble-incoming-light:
    backgroundColor: "{colors.light.surface-accented}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: 12px
  chat-bubble-outgoing:
    backgroundColor: "{colors.dark.bubble-outgoing}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: 12px
  chat-bubble-outgoing-light:
    backgroundColor: "{colors.light.bubble-outgoing}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: 12px
  code-panel:
    backgroundColor: "{colors.dark.surface-muted}"
    textColor: "{colors.dark.on-surface-muted}"
    typography: "{typography.code-md}"
    rounded: "{rounded.lg}"
    padding: 16px
  code-panel-light:
    backgroundColor: "{colors.light.surface-muted}"
    textColor: "{colors.light.on-surface-muted}"
    typography: "{typography.code-md}"
    rounded: "{rounded.lg}"
    padding: 16px
  nav-link:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.tertiary}"
    typography: "{typography.label-md}"
  nav-link-light:
    backgroundColor: "{colors.light.surface-elevated}"
    textColor: "{colors.light.on-surface-subtle}"
    typography: "{typography.label-md}"
  divider:
    backgroundColor: "{colors.dark.outline-subtle}"
    textColor: "{colors.dark.on-surface}"
    height: 1px
  divider-light:
    backgroundColor: "{colors.light.outline-subtle}"
    textColor: "{colors.light.on-surface}"
    height: 1px
  outline-control:
    backgroundColor: "{colors.dark.outline}"
    textColor: "{colors.dark.on-surface}"
  outline-control-light:
    backgroundColor: "{colors.light.outline}"
    textColor: "{colors.light.on-surface}"
  metadata:
    backgroundColor: "{colors.dark.surface-elevated}"
    textColor: "{colors.dark.on-surface-subtle}"
    typography: "{typography.body-sm}"
  metadata-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface-subtle}"
    typography: "{typography.body-sm}"
  agent-status:
    backgroundColor: "{colors.dark.surface-elevated}"
    textColor: "{colors.primary}"
    typography: "{typography.label-sm}"
```

- **Theme variants** — each component has a dark entry (no suffix) and a `-light` entry; the dark one is the default.
- **Buttons** — primary (Glow) for the one main action per screen; secondary is outlined with `outline`; approve
  (Gold) exists only inside approval cards.
- **Approval card** — gold 1px border on `approval-surface`, title "Approval needed", the exact command in a
  `code-panel`, then Allow / Allow always / Deny.
- **Chat** — incoming bubbles on `surface-accented`, outgoing on `bubble-outgoing`; the corner nearest the sender
  is `rounded.sm`.
- **Divider** — 1px `outline-subtle` lines between header, sections and the fact strip.
- **Code panel** — every command block; copy button top right; optional tabs for Server / Modules.

## Console

```yaml
console:
  typography: "{typography.code-md}"
  fontFamily: "SF Mono, JetBrains Mono, ui-monospace, Menlo, Consolas, monospace"
  fontSize: 13px
  lineHeight: 1.5
  surface: "#000000"
  strong: "#FFFFFF"
  text: "#BFBFBF"
  quiet: "#999999"
  dim: "#5F5F5F"
  request: "#373737"
  system: "#FFC104"
  system-second: "#00CCCC"
  status: "#EF9070"
  ok: "#4EBA48"
  error: "#DC5A5A"
  path: "#B1B9F9"
  diff-removed: "#3D0100"
  diff-removed-sign: "#DC5A5A"
  diff-added: "#022800"
  diff-added-sign: "#50C850"
  syntax-keyword: "#F92662"
  syntax-type: "#49D9EF"
  syntax-name: "#A6E221"
  syntax-string: "#E6DB74"
  syntax-number: "#AE81FF"
  syntax-parameter: "#FD971F"
  syntax-comment: "#75715E"
```

The console view of the client app: the chats of a project as terminal sessions in the manner of Claude Code. The
palette is the member's choice in the settings: **black** — the one the agent owner gave (the values above), **dark** —
on the colours of the dark theme of the app, **light** — on white; until one is chosen it is the one of the same name as the theme.
The app itself has three themes as well: dark (the night blue of the brand, the default), black (the same on pure
black with neutral greys; `.dark[data-theme='black']` in `theme.css`) and light. `console.css` holds the three sets. Every block of code, every diff and the
viewer panel take the same palette in both views. JetBrains Mono ships with the app, SF Mono is taken from the device where it is (its
licence does not allow shipping it). Ligatures are off: `--` is two signs.

- **strong** — what stands out in a text: bold, headings (bold, not larger), what the person typed, the name of a tool.
- **request** — the bar under a message of a person after `›`; another person's name goes before the sign.
- **quiet / dim** — metadata; a placeholder, the numbers of lines and hints.
- **system** — what asks the person to decide: the numbered choices of a card. **system-second** — links, focus.
- **status** — the turn that goes on: `✻` and the dot of a running step. **ok / error** — the dot `●` of a step that
  ended; the dot of an answer is `strong`.
- **waiting** — a message the agent has not got yet is marked `— waits its turn` in `quiet`; the line over the input
  offers `[↑ Edit]` in `system` and `[Ctrl+X Take back]` in `quiet`, as other choices of the person.
- **path** — code in a line and paths; they have no box in the console. A press on a path copies it.
- Lists begin with `–`; a table is drawn in thin lines of the colour of the text and never wider than the feed: cells
  wrap.
- A block of code has numbers of lines (a single line has none), no border in the console, a border and `rounded.md` in
  the chat. A diff: the path and the counts, then lines on `diff-removed` and `diff-added` with the number and the sign.
- Text passes WCAG AA (4.5:1) on what it lies on. Quieter on purpose, not for anything that must be read: `dim` 3.3:1,
  `syntax-comment` 4.3:1, the sign of a removed line 4.4:1. `test/console/palette.test.ts` keeps these numbers.
- `src/theme/console.css` implements the palette as `--c-*` on `.m-console`, `.m-code` and `.m-dockview` (by `data-palette` of the root) and sets
  the `--ui-*` tokens anew there; a piece of code carries its role (`m-s-keyword`, …), the colours of the roles are `--s-*` there and, the same values, in `src/render/shiki-theme.ts`. The site has no console.

## Do's and Don'ts

- Do keep gold for human decisions; don't use it as a decorative accent.
- Do show the product working (a real Telegram exchange) instead of abstract illustrations.
- Do use the brand images from `references/images/` as photographic material; don't add stock 3D or emoji.
- Do state limits honestly (Telegram and WebSocket, Docker Compose install); don't imply features Mercurius lacks.
- Don't use gradient washes on cards, drop shadows, all-caps eyebrows or numbered markers on non-sequential content.
- Don't animate sections on scroll; the hero sequence is the only motion on load.
