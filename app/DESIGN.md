---
version: alpha
name: SteamKey.Trade
description: Monochrome, dense Vuetify 3 design system for SteamKey.Trade, based on installed Vuetify 3.13 defaults with SteamKey.Trade theme overrides and feature-area conventions.
---

## Overview

SteamKey.Trade is a community platform for trading Steam product keys. It is a client-rendered Nuxt 4 SPA built with Vuetify 3, where users manage an encrypted vault, build library/wishlist/tradelist/blacklist collections, find matches, and trade. The visual language is **monochrome, practical, and information-dense**: neutral surfaces, restrained borders, compact typography, Material Design Icons (MDI), and semantic status colors used only for meaning.

### Brand & style principles

- **Vuetify 3 first, minimal overrides.** Inherit Vuetify 3.13 component metrics, spacing, radius, typography, elevation, and motion. Only the theme values in `app/vuetify.config.js` override the framework.
- **Calm and utilitarian.** Avoid decorative gradients, novelty shapes, and heavy shadows. Use surface hierarchy, 1px borders, and 4px/8px spacing rhythm to organize dense controls.
- **One visual language for shared surfaces.** Use `SPanel` for bordered form/list/export sections, `SListRow` for compact editable rows, and `SDialog` for dialogs. Keep dialogs and outer cards on the standard Vuetify 4px radius/elevation.
- **Semantic theming only.** Build with Vuetify CSS variables (`rgb(var(--v-theme-*))`, `rgba(...)` with theme opacity vars) so light and dark themes work automatically. Do not hard-code hex colors in components.
- **Accessible by default.** Every icon-only control has a tooltip and `aria-label`; keyboard paths exist for all actions; reorder controls are not drag-only; focus-visible states are clear; status changes use polite live announcements.

### Vuetify 3 defaults vs project overrides

This document targets the installed **`vuetify@3.13.8`** (`package.json` declares `^3.13.8`; verified in `node_modules/vuetify/package.json`). There is no official Vuetify `DESIGN.md`; community Vuetify 4 design documents must not be copied into this Vuetify 3 project.

| Source of truth | Location | What it contributes |
| --- | --- | --- |
| Project theme config | `app/vuetify.config.js` (lines 3–17 social colors, lines 27–44 theme) | `defaultTheme: 'system'`; light `primary #363636` / `secondary #d6d6d6`; dark `primary #fff` / `secondary #363636`; social brand colors merged into both themes. Also registers `VPie`/`VAvatarGroup` and sets `VWindow.touch: false`, which are not visual tokens. |
| Vuetify 3 theme defaults | `node_modules/vuetify/lib/composables/theme.js` (`genDefaults`) | Default light/dark surfaces, status colors, `on-*` generation via `getForeground`, opacity variables, and `system` theme matching. Vuetify's default theme is `light`, default light `primary` is `#1867C0` and `secondary` is `#48A9A6`; default dark `primary` is `#2196F3` and `secondary` is `#54B6B2`. These are **not** used here. |
| Vuetify 3 SASS settings | `node_modules/vuetify/lib/styles/settings/_variables.scss` | Roboto typography scale, 4px spacer, 12-column grid, 24px gutter, 16px container padding, breakpoints, radius map, transition durations/easings. |
| Vuetify 3 elevation | `node_modules/vuetify/lib/styles/settings/_elevations.scss` | 0–24 three-layer Material 2 shadows. |
| Vuetify 3 transitions | `node_modules/vuetify/lib/styles/generic/_transitions.scss` | Dialog enter/leave timings, generic transition timing, `prefers-reduced-motion` gating. |
| Vuetify 3 states/variants | `node_modules/vuetify/lib/styles/tools/_states.sass`, `_variant.sass` | Hover/focus/activated opacities and tonal/text/plain underlays. |
| Vuetify 3 component metrics | `node_modules/vuetify/lib/components/<Component>/_variables.scss` and `.css` | Button, field, card, alert, chip, list, table, toolbar/app bar, dialog, expansion panel, snackbar defaults. |

Vuetify's deep theme merge leaves its default `primary-darken-1` (`#1F5592` light / `#277CC1` dark) and `secondary-darken-1` (`#018786` light / `#48A9A6` dark) in the generated palette because `theme.variations.colors` is empty. Do not use those stale derived colors; use the semantic color plus Vuetify's state opacity variables instead.

Validation for this document: run `npx -p @google/design.md designmd lint app/DESIGN.md` (on Windows, the dot-free `designmd` alias avoids the `.md` file-association issue) or `npx @google/design.md lint app/DESIGN.md` on platforms where the package binary resolves directly. The linter's `orphaned-tokens` warnings are expected for the complete light/dark/social palette because not every color is referenced by a component token; structural errors and broken references must remain at zero.

## Colors

The palette is intentionally monochrome. Light mode uses graphite (`#363636`) as primary and light gray (`#d6d6d6`) as secondary on white surfaces; dark mode inverts to white (`#fff`) primary and graphite (`#363636`) secondary on `#121212` / `#212121` surfaces. Status colors and social brand colors are the only chromatic accents.

### Light and dark theme colors

| Role | Light | Dark | Notes |
| --- | --- | --- | --- |
| `primary` | `#363636` | `#fff` | Project override in `app/vuetify.config.js` |
| `secondary` | `#d6d6d6` | `#363636` | Project override in `app/vuetify.config.js` |
| `background` | `#FFFFFF` | `#121212` | Vuetify 3 default |
| `surface` | `#FFFFFF` | `#212121` | Vuetify 3 default |
| `surface-bright` | `#FFFFFF` | `#ccbfd6` | Vuetify 3 default |
| `surface-light` | `#EEEEEE` | `#424242` | Vuetify 3 default |
| `surface-variant` | `#424242` | `#c8c8c8` | Vuetify 3 default |
| `on-surface-variant` | `#EEEEEE` | `#000000` | Declared in Vuetify 3 default palette, not re-derived from `surface-variant` |
| `error` | `#B00020` | `#CF6679` | Vuetify 3 default |
| `info` | `#2196F3` | `#2196F3` | Vuetify 3 default |
| `success` | `#4CAF50` | `#4CAF50` | Vuetify 3 default |
| `warning` | `#FB8C00` | `#FB8C00` | Vuetify 3 default |

Vuetify generates `on-*` foreground tokens with `getForeground` in `node_modules/vuetify/lib/util/colorUtils.js`: light `on-primary #fff`, `on-secondary #000`, `on-surface #000`, `on-background #000`, `on-surface-light #000`, `on-surface-bright #000`, `on-error #fff`; dark `on-primary #000`, `on-secondary #fff`, `on-surface #fff`, `on-background #fff`, `on-surface-light #fff`, `on-surface-bright #000`, `on-error #fff`; `on-info`, `on-success`, and `on-warning` are `#fff` in both themes. `on-surface-variant` remains the declared default above.

### Social brand colors

Defined in `app/vuetify.config.js` and merged into both themes: `steam #000000`, `twitch #6441a5`, `discord #7289da`, `origin #f56c2d`, `battlenet #00aeff`, `epicgames #313131`, `uplay #0096d6`, `facebook #3b5998`, `twitter #00aced`, `linkedin #007bb6`, `youtube #bb0000`, `whatsapp #4dc247`, `instagram #c32aa3`. Use these only for brand/platform identity, not as general action colors.

### Vuetify theme opacity variables

These variables are emitted by Vuetify 3 and are the preferred way to express states, borders, and emphasis:

| CSS variable | Light | Dark |
| --- | --- | --- |
| `--v-border-color` | `#000000` | `#FFFFFF` |
| `--v-border-opacity` | `0.12` | `0.12` |
| `--v-high-emphasis-opacity` | `0.87` | `1` |
| `--v-medium-emphasis-opacity` | `0.60` | `0.70` |
| `--v-disabled-opacity` | `0.38` | `0.50` |
| `--v-idle-opacity` | `0.04` | `0.10` |
| `--v-hover-opacity` | `0.04` | `0.04` |
| `--v-focus-opacity` | `0.12` | `0.12` |
| `--v-selected-opacity` | `0.08` | `0.08` |
| `--v-activated-opacity` | `0.12` | `0.12` |
| `--v-pressed-opacity` | `0.12` | `0.16` |
| `--v-dragged-opacity` | `0.08` | `0.08` |
| `--v-theme-kbd` / `--v-theme-on-kbd` | `#EEEEEE` / `#000000` | `#424242` / `#FFFFFF` |
| `--v-theme-code` / `--v-theme-on-code` | `#F5F5F5` / `#000000` | `#343434` / `#CCCCCC` |

### Implementation rules

- Use `rgb(var(--v-theme-*))` for solid theme colors and `rgba(var(--v-theme-<color>), var(--v-<state>-opacity))` for tinted/overlay states. Examples: `rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity))`, `rgba(var(--v-theme-on-surface), var(--v-focus-opacity))`, `rgba(var(--v-border-color), var(--v-border-opacity))`.
- Never hard-code a hex/rgb palette value in a component. The hex values in this file are normative token definitions and source notes only.
- Use semantic status colors (`error`, `info`, `success`, `warning`) for meaning, not decoration. Prefer `variant="tonal"` alerts and chips so status color is a tint rather than a large solid block.
- The component tokens below document light-theme reference values; dark mode resolves the corresponding `colors.dark.*` tokens through Vuetify CSS variables at runtime.

```yaml
colors:
  primary: "#363636"
  on-primary: "#ffffff"
  secondary: "#d6d6d6"
  on-secondary: "#000000"
  error: "#B00020"
  on-error: "#ffffff"
  info: "#2196F3"
  on-info: "#ffffff"
  success: "#4CAF50"
  on-success: "#ffffff"
  warning: "#FB8C00"
  on-warning: "#ffffff"
  light:
    primary: "#363636"
    on-primary: "#ffffff"
    secondary: "#d6d6d6"
    on-secondary: "#000000"
    background: "#FFFFFF"
    surface: "#FFFFFF"
    surface-bright: "#FFFFFF"
    surface-light: "#EEEEEE"
    surface-variant: "#424242"
    on-background: "#000000"
    on-surface: "#000000"
    on-surface-bright: "#000000"
    on-surface-light: "#000000"
    on-surface-variant: "#EEEEEE"
    error: "#B00020"
    on-error: "#ffffff"
    info: "#2196F3"
    on-info: "#ffffff"
    success: "#4CAF50"
    on-success: "#ffffff"
    warning: "#FB8C00"
    on-warning: "#ffffff"
  dark:
    primary: "#fff"
    on-primary: "#000000"
    secondary: "#363636"
    on-secondary: "#ffffff"
    background: "#121212"
    surface: "#212121"
    surface-bright: "#ccbfd6"
    surface-light: "#424242"
    surface-variant: "#c8c8c8"
    on-background: "#ffffff"
    on-surface: "#ffffff"
    on-surface-bright: "#000000"
    on-surface-light: "#ffffff"
    on-surface-variant: "#000000"
    error: "#CF6679"
    on-error: "#ffffff"
    info: "#2196F3"
    on-info: "#ffffff"
    success: "#4CAF50"
    on-success: "#ffffff"
    warning: "#FB8C00"
    on-warning: "#ffffff"
  social:
    steam: "#000000"
    twitch: "#6441a5"
    discord: "#7289da"
    origin: "#f56c2d"
    battlenet: "#00aeff"
    epicgames: "#313131"
    uplay: "#0096d6"
    facebook: "#3b5998"
    twitter: "#00aced"
    linkedin: "#007bb6"
    youtube: "#bb0000"
    whatsapp: "#4dc247"
    instagram: "#c32aa3"
```

## Typography

The type system is the Vuetify 3 default **Roboto** scale (`'Roboto', sans-serif` for both headings and body), with `1rem` root size and `1.5` root line-height from `node_modules/vuetify/lib/styles/settings/_variables.scss`. Use the corresponding Vuetify `text-*` utility classes (`text-h1` … `text-overline`, `text-button`) instead of ad-hoc font sizes.

| Token / utility | Size | Weight | Line height | Letter spacing | Transform | Typical use |
| --- | --- | --- | --- | --- | --- | --- |
| `h1` (`text-h1`) | `6rem` / 96px | 300 | 1 | `-0.015625em` | none | Rare marketing/hero heading |
| `h2` (`text-h2`) | `3.75rem` / 60px | 300 | 1 | `-0.0083333333em` | none | Large display heading |
| `h3` (`text-h3`) | `3rem` / 48px | 400 | 1.05 | normal | none | Page hero heading |
| `h4` (`text-h4`) | `2.125rem` / 34px | 400 | 1.175 | `0.0073529412em` | none | Section hero heading |
| `h5` (`text-h5`) | `1.5rem` / 24px | 400 | 1.333 | normal | none | App bar title (default) |
| `h6` (`text-h6`) | `1.25rem` / 20px | 500 | 1.6 | `0.0125em` | none | Card/dialog title |
| `subtitle-1` | `1rem` / 16px | 400 | 1.75 | `0.009375em` | none | Supporting heading |
| `subtitle-2` | `0.875rem` / 14px | 500 | 1.6 | `0.0071428571em` | none | Panel header, section title |
| `body-1` | `1rem` / 16px | 400 | 1.5 | `0.03125em` | none | Default body and field text |
| `body-2` | `0.875rem` / 14px | 400 | 1.425 | `0.0178571429em` | none | Dense table/card text |
| `button` | `0.875rem` / 14px | 500 | 2.6 | `0.0892857143em` | uppercase | Button text, chip font-size source |
| `caption` | `0.75rem` / 12px | 400 | 1.667 | `0.0333333333em` | none | Metadata; pair with `text-medium-emphasis` |
| `overline` | `0.75rem` / 12px | 500 | 2.667 | `0.1666666667em` | uppercase | Field/table labels and overline metadata |

Notes:

- Vuetify's button typography is authored at 14px/500 and rendered uppercase with `0.0892857143em` letter spacing. Icon-only buttons inherit the button box but use a 24px default icon (icon font-size `1rem`).
- `h3` and `h5` use CSS `letter-spacing: normal` in Vuetify 3. The DESIGN.md typography schema only accepts Dimension values (`px`, `em`, `rem`) for `letterSpacing`, so those two tokens omit the field; implement them with CSS `letter-spacing: normal` from `_variables.scss`.
- Chips reuse the button font size (`0.875rem`) but Vuetify's chip CSS sets `font-weight: 400` and does not uppercase; do not add custom type sizes for chips.
- Export preview code uses the existing monospace stack `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` at `0.78rem` with line-height `1.45`, `tab-size: 2`, and 12px padding. This is component-specific code presentation, not a replacement for the Vuetify UI type scale.
- Metadata uses `text-caption text-medium-emphasis`; overline labels use `text-overline`. Dialog titles use `v-card-title` (`h6`) with a 24px leading icon.

```yaml
typography:
  h1:
    fontFamily: "Roboto, sans-serif"
    fontSize: 6rem
    fontWeight: 300
    lineHeight: 1
    letterSpacing: -0.015625em
  h2:
    fontFamily: "Roboto, sans-serif"
    fontSize: 3.75rem
    fontWeight: 300
    lineHeight: 1
    letterSpacing: -0.0083333333em
  h3:
    fontFamily: "Roboto, sans-serif"
    fontSize: 3rem
    fontWeight: 400
    lineHeight: 1.05
  h4:
    fontFamily: "Roboto, sans-serif"
    fontSize: 2.125rem
    fontWeight: 400
    lineHeight: 1.175
    letterSpacing: 0.0073529412em
  h5:
    fontFamily: "Roboto, sans-serif"
    fontSize: 1.5rem
    fontWeight: 400
    lineHeight: 1.333
  h6:
    fontFamily: "Roboto, sans-serif"
    fontSize: 1.25rem
    fontWeight: 500
    lineHeight: 1.6
    letterSpacing: 0.0125em
  subtitle-1:
    fontFamily: "Roboto, sans-serif"
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.75
    letterSpacing: 0.009375em
  subtitle-2:
    fontFamily: "Roboto, sans-serif"
    fontSize: 0.875rem
    fontWeight: 500
    lineHeight: 1.6
    letterSpacing: 0.0071428571em
  body-1:
    fontFamily: "Roboto, sans-serif"
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0.03125em
  body-2:
    fontFamily: "Roboto, sans-serif"
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.425
    letterSpacing: 0.0178571429em
  button:
    fontFamily: "Roboto, sans-serif"
    fontSize: 0.875rem
    fontWeight: 500
    lineHeight: 2.6
    letterSpacing: 0.0892857143em
  caption:
    fontFamily: "Roboto, sans-serif"
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1.667
    letterSpacing: 0.0333333333em
  overline:
    fontFamily: "Roboto, sans-serif"
    fontSize: 0.75rem
    fontWeight: 500
    lineHeight: 2.667
    letterSpacing: 0.1666666667em
```

## Layout

Layout follows the **Vuetify 3 fluid 12-column grid**: 12 columns, `24px` horizontal gutter (`$grid-gutter: $spacer * 6`), `8px` form grid gutter (`$form-grid-gutter: $spacer * 2`), and `16px` container horizontal padding (`$container-padding-x: $spacer * 4`). Containers have max-widths `900px` (`md`), `1200px` (`lg`), `1800px` (`xl`), and `2400px` (`xxl`), derived from `0.9375 × breakpoint` in `_variables.scss`.

The spacing rhythm is a **4px base scale** (`$spacer: 4px`, utility steps `0–16`, so `pa-4 = 16px`, `ga-2 = 8px`). Use 4px/8px for tight control internals, 8px/12px for panel bodies and row gaps, 16px for form groups and grid gutters, and 24px for dialog outer padding and large section separation. Dense surfaces should stay scannable rather than cramped: panel body padding is 8px by default, `SPanel` rows use `gap: 8px`, and dialog bodies use Vuetify's `16px 24px 24px` padding.

Breakpoints from Vuetify 3: `xs` 0, `sm` 600px, `md` 960px, `lg` 1280px, `xl` 1920px, `xxl` 2560px. Feature layouts switch from multi-column to a single scrolling column below `md` (`max-width: 959px`, matching the export dialog's two-pane to stacked transition). Keep `TableFilterEditor` filter rows on their responsive grid (field/operation/value stack at `max-width: 600px`).

```yaml
spacing:
  none: 0px
  base: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  xxxl: 48px
  grid:
    columns: 12
    gutter: 24px
    form-gutter: 8px
    container-padding: 16px
    breakpoints:
      xs: 0px
      sm: 600px
      md: 960px
      lg: 1280px
      xl: 1920px
      xxl: 2560px
    container-max-widths:
      md: 900px
      lg: 1200px
      xl: 1800px
      xxl: 2400px
```

## Elevation & Depth

Depth comes from **Vuetify 3 Material 2 elevation classes (`e0`–`e24`)**, not custom shadows. Each shadow is a three-layer stack using `--v-shadow-key-umbra-opacity` (`rgba(0, 0, 0, 0.2)`), `--v-shadow-key-penumbra-opacity` (`rgba(0, 0, 0, 0.14)`), and `--v-shadow-key-ambient-opacity` (`rgba(0, 0, 0, 0.12)`) from `_elevations.scss`. Use the semantic `elevation-*` utility/`elevation` prop; do not author raw shadow lists in components.

Representative Vuetify 3 levels (all three layers in order: umbra, penumbra, ambient):

- **e1:** `0 2px 1px -1px`, `0 1px 1px 0`, `0 1px 3px 0` — default `v-card` elevation.
- **e2:** `0 3px 1px -2px`, `0 2px 2px 0`, `0 1px 5px 0` — default `v-btn` elevated state.
- **e3:** `0 3px 3px -2px`, `0 3px 4px 0`, `0 1px 8px 0`.
- **e4:** `0 2px 4px -1px`, `0 4px 5px 0`, `0 1px 10px 0` — select menu and app bar default.
- **e6:** `0 3px 5px -1px`, `0 6px 10px 0`, `0 1px 18px 0` — snackbar default.
- **e8:** `0 5px 5px -3px`, `0 8px 10px 1px`, `0 3px 14px 2px` — card hover / elevated button active.
- **e24:** `0 11px 15px -7px`, `0 24px 38px 3px`, `0 9px 46px 8px` — dialog default.

Feature policy:

- **Panels are flat.** `SPanel` uses `v-sheet border` with surface background and no elevation; hierarchy comes from the 1px border and surface contrast. Do not put heavy shadows on form/list/export panels.
- **Outer dialogs keep Vuetify defaults:** 4px radius and e24 shadow, with 24px dialog margin and card/text/action padding from `VDialog`/`VCard`.
- **Flat/text/tonal/outlined controls have no shadow.** Only `elevated` controls, default cards, menus, snackbars, and dialogs carry shadow. In the affected surfaces, prefer `flat`, `text`, and `tonal` variants.
- **Borders use semantic tokens:** `rgba(var(--v-border-color), var(--v-border-opacity))` (12% in both themes), and `SListRow` hover/focus tint uses `rgba(var(--v-theme-on-surface), 0.05)`.

## Shapes

Shape language is **soft-squared Material Design**. The root radius is **4px** (`$border-radius-root: 4px`); Vuetify maps `0`, `sm 2px`, default/base `4px`, `lg 8px`, `xl 24px`, `pill 9999px`, `circle 50%`, and `shaped 24px 0` (`_variables.scss`). Use `rounded` utilities/`rounded` prop names rather than bespoke border-radius values.

- **4px:** default buttons, fields, cards, alerts, dialogs, expansion panels, snackbars.
- **8px:** `SPanel` and `SListRow` (project convention for bordered form/list/export sections and compact editable rows).
- **Pill (`9999px`):** chips and selectable tags.
- **Circle (`50%`):** avatars, icon buttons (unless `rounded` override; `v-btn--rounded --icon` uses 4px). Because the DESIGN.md `rounded` schema accepts only `px`/`rem`/`em`, `circle: 50%` is documented here in prose and implemented with Vuetify's `rounded="circle"` utility rather than a YAML token.
- **Filled inputs:** Vuetify filled variant has top corners at 4px and bottom corners at 0 (`v-field--variant-filled`); this is expected, not a bug.

```yaml
rounded:
  none: 0px
  sm: 2px
  base: 4px
  lg: 8px
  xl: 24px
  pill: 9999px
```

## Motion & Micro-interaction

Motion is **fast, understated, and purposeful**. The Vuetify 3 root transition duration is `0.3s` (`300ms`) and move transition is `0.5s` (`500ms`), with standard `cubic-bezier(0.4, 0, 0.2, 1)`, decelerated `cubic-bezier(0, 0, 0.2, 1)` for entering, and accelerated `cubic-bezier(0.4, 0, 1, 1)` for leaving. Component transitions run around `0.15s–0.2s`: fields `0.15s` (subtle filled overlay `250ms`), select/bootable `0.2s`, chips filter `0.15s`, list subheaders/alert plain `0.2s`, toolbar/app bar `0.2s`, button/table/card `0.28s`. Dialog enter is `225ms` decelerated and leave `125ms` accelerated with `transform` + `opacity` (`scale(0.9)` → `1`). Ripples use `transform .25s`/`opacity .1s` decelerated in and `opacity .3s` decelerated out.

Rules:

- Prefer `transform` and `opacity`; avoid animating layout properties such as width/height unless Vuetify's expansion/expand transition owns it.
- Nothing loops or moves purely for decoration. Honor `prefers-reduced-motion`: Vuetify wraps its transition rules in `@media (prefers-reduced-motion: no-preference)`; any custom transition must do the same and keep all controls usable without animation.
- **Micro-interactions:** use Vuetify state overlays (`hover-opacity`, `focus-opacity`, `pressed-opacity`, `activated-opacity`) rather than custom color flashes. `SListRow` transitions background-color `0.15s ease` and tints hover/focus-within with `rgba(var(--v-theme-on-surface), 0.05)`.
- **Reorder feedback:** dragging reduces the dragged row to `opacity: 0.45` and switches the handle to `cursor: grabbing`; a 2px primary drop indicator appears before/after the target row with 4px horizontal inset. Do not jitter live order while dragging; commit on drop and announce a polite status message such as `Moved Title to position 2 of 5`.
- **Accessibility:** every reorder surface provides visible move-up/move-down buttons alongside the drag handle (WCAG 2.5.7 non-drag alternative), focus-visible outlines, and a `role="status" aria-live="polite"` region. Preview updates use `aria-live="polite"` where appropriate.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
  component-transition:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
  surface-enter:
    duration: 225ms
    delay: 0ms
    timingFunction: cubic-bezier(0, 0, 0.2, 1)
  surface-exit:
    duration: 125ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
  root-transition:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
  move-transition:
    duration: 500ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Concise, calm, practical, and trustworthy. Write like a utility for traders: say what the control does and what happens next. Avoid hype, exclamation marks, jokes in error states, and unnecessary filler.
- **Capitalization:** Author labels, headings, buttons, menu items, and form labels in **sentence case** (`Save format`, `Visible columns`, `Custom links`, `Move up`, `Clear filters`). Vuetify's button typography applies CSS uppercase as a visual treatment; do not write ALL CAPS source copy. Product/section names that are proper nouns keep their casing (`Steam`, `Markdown`, `BBCode`, `JSON`, `CSV`, `TSV`).
- **Terminology:** Use the product's canonical terms consistently:
  - **`multiple collection filters`** (never “multiple inclusion filters”) for the collection-filter logic tooltip and related copy.
  - **`custom columns`** for user-defined export columns created with `Column title` and `Cell template` fields using the same `{token}` template syntax and token picker as the row template (e.g. a `Steam URL` column with `https://store.steampowered.com/app/{id}`); do not surface fixed column presets.
  - **`visible columns`** for table columns shown in the app table.
  - **`custom links`** for user-defined app links and their URL tokens.
  - **`format`** for output format and saved formats (`Save format`, `Format name`, `Delete format`); avoid “preset” in user-facing copy except internal identifiers/preferences.
  - **`collection`**, **`library`**, **`wishlist`**, **`tradelist`**, **`blacklist`**, **`vault`**, **`app`**, **`key`**, **`trade`**, **`match`** as defined by the domain model.
- **Button and action labels:** Use verb phrases naming the outcome: `Export …`, `Copy`, `Download`, `Save format`, `Move up`, `Move down`, `Remove`, `Retry`, `Reset to defaults`, `Apply 2 filters`. Never use vague `OK`/`Submit`. Use `Cancel` or `Close` for dismissal; do not render both a header `X` and a footer `Close`.
- **Empty, loading, and error states:** Explain what is happening and offer the direct next action.
  - Loading: attach the loader indicator to the dialog/card (`v-card :loading="loading"`) rather than inside one pane, and keep the progress label such as `Loading 40 of 120 apps...` plus a retry path if loading fails.
  - Empty preview/list: centered, disabled, italic text (`text-disabled font-italic`), e.g. `No apps match these filters` in the export preview or table empty state. Do not render placeholder copy in normal body emphasis.
  - Error: state what failed in plain language and provide `Retry` or the relevant corrective action; surface edge-function errors via the app snackbar (`snackbarStore.set('error', message)`).
  - Alerts: compact and tonal (`density="compact" variant="tonal"`), with a short message and inline action when useful.
- **Numbers, dates, and units:** Counts use pluralization (`1 filter` / `2 filters`, `1 line` / `2 lines`), export preview footer reports `lines` and `chars`/`KB`/`MB`, and date/boolean/empty-value presentation follows the selected export format options (e.g. `YYYY-MM-DD`, `Yes / No`, `Empty`/`Dash (-)`/`N/A`). Keep numbers and units readable and avoid unnecessary precision.

## Components

Shared primitives use the `S` prefix (`SPanel`, `SListRow`, `SDialog`, `SPageContent`, `SSnackbar`, `SQuickFilters`, `SCarousel`); domain components live under `app/components/<Domain>/`. Component tokens below are light-theme reference values; implement with Vuetify props/utilities and semantic CSS variables so dark mode swaps automatically.

### Dialog

Anatomy: **icon + title header → divider → body → divider → actions**. Use `<s-dialog>` and `useDialog()`. Header uses `v-card-title` (`h6`, 20px/500) with a 24px MDI icon and `ga-2`; body is `v-card-text`; actions are `v-card-actions` with a trailing action group.

- Vuetify dialog defaults: 4px card radius, e24 shadow, 24px viewport margin, card text padding `16px 24px 24px`, actions `min-height: 52px` with `8px` padding and flex-end justification.
- Secondary `Cancel`/`Close` is `variant="text"`; primary action is `color="primary" variant="tonal"`; destructive/reset actions (e.g. `Clear filters`, `Reset to defaults`, `Delete format`) use `color="error" variant="text"`.
- Do not duplicate a header close icon with a footer `Close`; choose one dismissal path per dialog.
- Export dialog uses `max-width="1280"` and a responsive layout: options left, filters above a flexible preview right, stacking to one column below `md` (960px).
- Table Configuration dialog uses `max-width="960"` and `v-row`/`v-col` (`cols="12" md="6"`) so `Visible columns` and `Custom links` sit side by side on desktop with room for their fields/tokens and stack below `md`; both use `SPanel` and the shared `InputItemList` for editable link rows.

### Panels and sections

- **`SPanel`** (`app/components/SPanel.vue`): flat `v-sheet border rounded="lg"` (8px) with `rgb(var(--v-theme-surface))` background and no shadow. Optional header: 18px icon + `text-subtitle-2` title, optional actions, min-height 44px, padding `4px 12px`, gap 12px, followed by divider. Header wraps when needed on narrow widths, with actions kept end-aligned (`margin-inline-start: auto`). Body padding 8px (sections can pass body classes such as `pa-3 d-flex flex-column ga-3` when a panel has multiple form groups). Optional footer: divider + `6px 12px` padding, `text-caption` medium-emphasis.
- Use `SPanel` for form/list/export/filter sections (`TableFilterEditor`, `DialogAppTableSettings`, export options, preview). Outer cards/dialogs remain standard Vuetify surfaces with 4px radius and default elevation.
- **Section title:** 14px/500 `text-subtitle-2` with an optional 18px leading icon and 8px gap. Use panel headers (`title`/`icon` props) instead of repeating custom `.section-title` CSS. Metadata beside a title uses `text-caption text-medium-emphasis`.
- **`SListRow`** (`app/components/SListRow.vue`): compact CSS grid row, `gap: 8px`, `align-items: center`, padding 4px, radius 8px, background transition `0.15s ease`; hover/focus-within background `rgba(var(--v-theme-on-surface), 0.05)`. A new-entry row (`isNew`) separated from existing rows gets `margin-top: 4px`, `padding-top: 8px`, and a 1px top border `rgba(var(--v-theme-on-surface), 0.12)`.
- Use `SListRow` inside `SPanel` for filter rows, export item lists, and ordered reorder rows. Keep fields compact (`density="compact"`), keep row action icons on 40px `rounded="lg"` text buttons (see Buttons), and size the trailing action column to `40px` where a grid defines it.

### Cards, lists, and app chrome

- **Cards:** Vuetify default `v-card` metrics are 4px radius, e1 elevation (e8 on hover), 0.28s standard transition, `10px 16px` card-item padding, `16px` card-text padding, `h6` 20px/500 title, 14px/400 subtitle/text, and card actions `min-height: 52px` with `8px` padding and `8px` gap. Outer cards and dialogs keep these defaults; `SPanel` is the flat, bordered, shadow-free alternative for form/list/export sections.
- **Lists:** Vuetify `v-list` defaults are `8px 0` list padding, `4px 16px` list-item padding, base list-item min-height `40px`, and default-density one-line / two-line / three-line minimums of `48px` / `64px` / `88px` (`VList/_variables.scss`; comfortable and compact densities step down from those). List titles use `body-1` and subtitles `body-2` with medium emphasis. Inside `SPanel`, project `SListRow` is the compact grid-row variant (4px padding, 8px radius).
- **App bar and toolbar:** Vuetify `VToolbar` / `VAppBar` default height is `64px` (extension height `48px`); the rendered `VToolbarTitle` / `VAppBarTitle` is `1.25rem`/400 with `1.75rem` line-height, letter-spacing `0`, and a `20px` inline start margin. Prominent toolbar density uses a `1.5rem`/400 title with `2.25rem` line-height and `6px` bottom padding. (`VAppBar/_variables.scss` declares `$app-bar-title-font-size` from `h5` `1.5rem`, while `VAppBarTitle` renders through `VToolbarTitle` and the generated CSS uses the `1.25rem` rule above.) `VAppBar` defaults to surface background, e4 elevation, and `0.2s` standard transitions.

### Buttons

- **Page actions:** `variant="flat"`, `color="primary"` when primary; default Vuetify metrics: 36px height, 4px radius, 14px/500 uppercase button typography with `0.0892857143em` letter spacing, `0 16px` padding, `min-width: 64px` at default size. Flat buttons have no shadow.
- **Dialog primary:** `color="primary" variant="tonal"`; Vuetify implements tonal with a transparent base plus `currentColor` underlay at `--v-activated-opacity` (0.12).
- **Inline/secondary:** `variant="text"` or `variant="tonal"`. Muted/secondary actions use default on-surface text; destructive/reset use `color="error"`.
- **Standard sizing:** Use the default button size/density (`36px` height, 4px radius, normal padding) for action buttons, including `Insert token`; do not use compact or extra-small text buttons that look thinner than site buttons. Compact density is reserved for field-internal triggers where space requires it.
- **Inline add/remove icons:** Row add/remove controls use text-only icon buttons (`variant="text"`) with no tonal/outlined circle fill: add uses `color="success"` (`mdi-plus`), remove uses `color="error"` (`mdi-close`), both with tooltip and `aria-label`. Keep the icon at small-button size (~18px) but use default icon-button density with `size="small"` and `rounded="lg"` so the hit area is a 40px square with 8px corners that fills the row height; size row action columns (e.g. filter/item-list grids) to `40px` to match.
- **Icon-only:** `variant="text"` or `variant="plain"`, with `v-tooltip:top="'Label'"` and matching `aria-label`; never ship an unlabeled icon button. Icon buttons are circular when given a background (`rounded="circle"`, 50%; the component token omits `rounded` because the DESIGN.md rounded schema rejects percentage units); text-only inline add/remove buttons intentionally have no fill and use `rounded="lg"`. Default icon-button density map from `VBtn/_variables.scss` is `default: 3`, `comfortable: 0`, `compact: -2` (compact subtracts `8px` from the base height/width; small size 28px yields 40px/28px/20px). Use `size="small"` at default density (`40px`) for row actions; avoid `density="compact"` on row action icons.
- Disable buttons when the action cannot run (e.g. no exportable rows, invalid new item) and keep `loading`/disabled state readable.

### Fields and inputs

- In affected export/filter/table-config surfaces, use **filled compact fields** matching the site majority: default `variant="filled"` (or explicit `variant="filled"`) + `density="compact"` + `hide-details` for inline controls.
- Vuetify defaults: field height 56px default, 48px comfortable, **40px compact**; 16px `body-1` input text; 4px top radius; filled background is `rgba(var(--v-theme-on-surface), var(--v-idle-opacity))` over surface with a 4% currentColor overlay; horizontal padding 16px; floating label scale 0.75; outlined border 1px/2px focused; details row 22px min-height with 6px top padding.
- Use `persistent-hint` when guidance must remain visible rather than disappearing on focus. Keep labels visible; use semantic `color="error"` and `:error-messages`/rules for validation.
- Do not mix outlined textareas into filled export/filter/table-config forms; use filled compact textareas with `auto-grow`, `hide-details`, and `rows="1"` so the collapsed height matches other compact fields (40px). Options that need multiple lines grow as content wraps instead of reserving a larger empty box.
- Keep inline append-inner controls (such as the icon-only token trigger) at 28px (`size="small"` + `density="comfortable"`, `rounded="lg"`) so the surrounding compact field stays 40px high instead of expanding to fit a 48px button.

### Chips, alerts, tables, and preview

- **Chips:** `variant="tonal" size="small"` in feature surfaces. Vuetify default chip: 32px height, pill radius (`9999px`), 14px font (button font-size) at weight 400, 12px inline padding; `size="small"` is 26px high with 10px inline padding. `density="compact"` subtracts 8px from height. Use prepend icons (e.g. `mdi-filter`, `mdi-sort`) and `text-caption`-style background for tags only where tonal semantic color helps.
- **Alerts:** compact and tonal: `density="compact" variant="tonal"` with `type="error|info|success|warning"`. Vuetify default alert padding 16px, 4px radius; compact density reduces vertical padding to 8px while keeping 16px inline padding. Use inline `append` actions such as `Retry` (`size="small" variant="text"`).
- **Tables:** use Vuetify `v-table` defaults: 56px header height, 52px row height, header font-weight 500, table font-size `0.875rem`, cell padding `0 16px`, row/header transitions `0.28s` standard. Compact density is 40px header / 36px row; comfortable is 48px/44px. Labels may use `text-overline`; metadata uses `text-caption text-medium-emphasis`.
- **Export preview:** rendered inside an `SPanel` titled `Preview` with row count metadata (`text-caption text-medium-emphasis`) in the panel actions and line/byte counts in the panel footer. The `<pre>` auto-grows to fit its content within the remaining panel space (`flex: 0 1 auto; min-height: 0; overflow: auto; padding: 12px`), uses the monospace stack/size above, `white-space: pre`, `tab-size: 2`, and `aria-live="polite"`. Clicking/activating the preview copies the output (with pointer cursor and accessible button semantics); the export dialog/card should shrink to content height rather than always expanding to the full viewport. Empty preview shows centered `No apps match these filters` in `text-disabled font-italic`. On small screens stack panes and cap the preview height (e.g. `max-height: 50vh; min-height: 160px`).

### Token picker

- `InputTokenMenu` renders **one plain, scrollable list of all available variables** with no group headings/subheaders. Include all available app field tokens so users can discover every supported variable and compose values (e.g. URLs) from them.
- List item typography is inverted from raw-code emphasis: use the human-readable description/label (`Title`, `Retail Price`, etc.) as the item **title** (`body-1`) and the token syntax (`{title}`) as the **subtitle** (`body-2`, medium emphasis).
- The text trigger (`Insert token`) uses standard default button sizing/density (`36px`, normal padding), not compact/thin sizing; icon-only append triggers use a compact 28px `rounded="lg"` icon button (`size="small"`, `density="comfortable"`) with tooltip + `aria-label` so they fit inside filled compact fields, and insert into the field value.
- Custom columns and custom links share the same `InputItemList` component for their `Column title`/`Cell template` and `Title`/`URL` rows; do not fork the list UI per feature.
- Token templates drive both the row template and custom columns. Template formats put a compact `Single line` switch in the `Row template` panel header (same switch treatment as `Match any`) that joins rows on one line; when enabled, a `Delimiter` compact text input (default `,`) appears in front of (left of) the switch and supplies the text inserted between rows, keeping the switch anchored in place. Table formats (including CSV/TSV) add `Custom columns` through `Column title` + `Cell template` rows with the token picker, rather than fixed column presets; tokens are only app fields (users compose URLs/computed values themselves in the template, e.g. `https://steamdb.info/app/{id}`).

### Reorder and drop indicator

- Use `InputOrderedList` for visible columns and dashboard widgets. Each row includes a dedicated `mdi-drag-vertical` handle (20px), title, move-up/move-down icon buttons, and remove; keep non-drag controls operable at all times.
- Drop target shows a **2px primary-colored line** before or after the target row (`height: 2px`, `border-radius: 2px`, left/right inset 4px, offset −3px from row edge). Dragged row dims to `opacity: 0.45` with `cursor: grabbing`.
- Add-column selection uses a compact filled autocomplete (`label` “Add column”, `"All selected"` when none remain), appends on selection, and clears back to `null` in `nextTick`.
- Announce moves through a visually hidden `role="status" aria-live="polite"` element (`Moved X to position N of M`). Avoid deprecated ARIA drag attributes; support pointer drag plus move buttons.

### Component tokens

```yaml
components:
  dialog:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.base}"
    padding: "{spacing.xl}"
  dialog-header:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.h6}"
  dialog-actions:
    backgroundColor: "{colors.light.surface}"
    padding: "{spacing.sm}"
    height: 52px
  panel:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.sm}"
  panel-header:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.subtitle-2}"
    padding: "{spacing.md}"
    height: 44px
  section-title:
    textColor: "{colors.light.on-surface}"
    typography: "{typography.subtitle-2}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
    height: 36px
  button-primary-tonal:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.primary}"
    typography: "{typography.button}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
    height: 36px
  button-secondary:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.button}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
    height: 36px
  button-destructive:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.error}"
    typography: "{typography.button}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
    height: 36px
  button-icon:
    textColor: "{colors.light.on-surface}"
    padding: "{spacing.none}"
    height: 36px
    width: 36px
  field:
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body-1}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
    height: 56px
  field-compact:
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body-1}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
    height: 40px
  chip:
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.pill}"
    padding: "{spacing.md}"
    height: 32px
  chip-small:
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.pill}"
    padding: 10px
    height: 26px
  alert:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.base}"
    padding: "{spacing.lg}"
  alert-compact:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.base}"
    padding: "{spacing.sm}"
  list-row:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.xs}"
  table-header:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.subtitle-2}"
    padding: "{spacing.lg}"
    height: 56px
  table-cell:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body-2}"
    padding: "{spacing.lg}"
    height: 52px
  preview:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
    padding: "{spacing.md}"
  drop-indicator:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.sm}"
    height: 2px
```

### Accessibility and interaction contracts

- Icon-only buttons require both a tooltip and descriptive `aria-label`; do not rely on icon shape alone.
- Every interactive control has a visible `:focus-visible` state. Keep focus outlines on Vuetify controls/rows and add a 2px outline or equivalent contrast ring where custom rows are focusable.
- Provide full keyboard paths for dialogs, filters, token menus, and reorder: Enter/Space activate, Escape closes menus/dialogs where Vuetify handles it, Tab order follows visual order, and move-up/move-down buttons provide the non-drag reorder path (WCAG 2.5.7).
- Announce reorder results politely; avoid announcing on every drag-over event. Preview output uses `aria-live="polite"` and empty/loading/error states remain readable.
- Maintain WCAG AA contrast for text and controls in both light and dark themes; do not place medium-emphasis text on low-contrast custom surfaces or use secondary gray as a text color on white.

## Do's and Don'ts

### Do's

- Do use installed **Vuetify 3** APIs/defaults and the token values in this file; derive new UI from Vuetify `text-*`, `rounded-*`, spacing, and elevation utilities.
- Do use semantic CSS variables (`rgb(var(--v-theme-*))`, `rgba(var(--v-theme-*), var(--v-*-opacity))`, `var(--v-border-opacity)`) so light/dark modes and state overlays stay consistent.
- Do use `SPanel` for form/list/export sections and `SListRow` for compact editable rows; keep panels flat, bordered, 8px radius, and shadow-free.
- Do keep outer cards/dialogs on the standard Vuetify 4px radius/elevation and follow the icon+title → divider → body → divider → actions dialog anatomy.
- Do use `variant="flat"` for page actions, `variant="tonal"` for dialog primary, `variant="text"`/`tonal` for inline/secondary, and `error` `text` for destructive/reset actions.
- Do use filled compact fields (`variant="filled" density="compact"`) with `hide-details` for inline controls and `persistent-hint` when help must stay visible.
- Do use default `36px` buttons for actions (including `Insert token`), 40px-square `rounded="lg"` text-only success/error icon buttons for inline add/remove, and centered `text-disabled font-italic` copy for empty states.
- Do use tonal small chips and compact tonal alerts; keep metadata on `text-caption text-medium-emphasis` and overline labels on `text-overline`.
- Do give every icon-only button a tooltip and `aria-label`, make focus-visible states obvious, and provide move up/down buttons plus polite live announcements for reorder.
- Do use “multiple collection filters”, “custom columns”, “visible columns”, “custom links”, and “format” consistently; write concise sentence-case labels and outcome-oriented buttons.
- Do validate changes against the light/dark themes, keyboard-only use, reduced-motion preference, and WCAG AA contrast. Lint this document with `npx -p @google/design.md designmd lint app/DESIGN.md` after token edits.

### Don'ts

- Don't copy Vuetify 4 community `DESIGN.md` values or invent component metrics that disagree with installed `node_modules/vuetify` 3.13.8 defaults.
- Don't hard-code hex/rgb palette values in components; don't use Vuetify's stale `primary-darken-1` / `secondary-darken-1` palette values for new UI.
- Don't change global Vuetify defaults across unrelated pages for a feature-area change; apply the system through shared primitives and feature components.
- Don't place heavy shadows or elevation on `SPanel`/`SListRow`; don't use inconsistent radii (panels 8px, standard cards/dialogs/controls 4px, chips pill).
- Don't mix outlined and filled inputs in the export/filter/table-config surfaces; don't hide guidance that users need by omitting persistent hints.
- Don't render both a header close `X` and a footer `Close` in the same dialog; don't use duplicate section/panel header markup when `SPanel` covers it.
- Don't ship unlabeled icon buttons or rely on hover tooltips as the only label; don't rely on drag-and-drop alone for reorder.
- Don't use drag-only chips that give no drop feedback; don't use deprecated ARIA drag attributes or animate layout properties unnecessarily.
- Don't remove Vuetify's reduced-motion protection; don't use looping/decorative motion.
- Don't say “multiple inclusion filters” or vague labels like `OK`/`Submit`; don't write ALL CAPS source labels or inconsistent product terminology.
