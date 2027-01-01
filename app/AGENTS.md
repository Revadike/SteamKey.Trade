# app/AGENTS.md

Nuxt client rules. Read the root `AGENTS.md` first for setup, the shared ORM, and repository-wide boundaries.

Nuxt 4 (`app/` is the source directory) with Vue 3 and Vuetify 3, plain JavaScript. `ssr: false`: everything renders in the browser and reads Supabase through RLS.

Before using an unfamiliar Nuxt or Vuetify API, check the current documentation (nuxt.com, vuetifyjs.com). Nuxt 4 differs from older training data, and Vuetify's deprecation linter is not always right.

## Commands

```bash
npm run dev:local                 # Nuxt dev server + edge function watcher (needs local Supabase)
npx eslint app/pages/apps.vue     # lint one file while iterating
npm run lint:fix                  # autofix the whole repo
npm run build                     # production build (Nitro cloudflare-pages)
npm run generate                  # static generation
```

There is no test runner. Do not run `npm test`.

## Imports and aliases

- `~`/`@` resolve to `app/`; `~~`/`@@` resolve to the repository root.
- Components, app composables, stores, and Vuetify components are auto-imported. Vuetify composables are not (`vuetify.moduleOptions.importComposables` is `false`), so import them from `vuetify` (`import { useDisplay } from 'vuetify'`); Nuxt's own `useLayout` would otherwise shadow Vuetify's.
- `app/assets/js/*` is **not** auto-imported: `import { formatDate } from '~/assets/js/format'`.
- Prefer `app/composables/*` (auto-imported) for feature-scoped logic, stateful/reactive orchestration, and app-domain APIs; give each file a `use*` entry point (plain helper exports are fine alongside it, e.g. `getMatchQuality` in `search-apps.js`). Keep `app/assets/js/*` for stateless helpers and static config, including domain-specific code such as `tutorial.js` or `validate.js`: it is explicitly imported and must not rely on Vue/Nuxt state.
- ESLint reads the generated `.nuxt/eslint.config.mjs`; if lint fails with a missing config, run `npx nuxt prepare`.

## Data access: pick the right layer

| Need | Use |
| --- | --- |
| Entity read/write, entity business rules | `useORM()` instance: `new User(id)`, `load()`, `save()` |
| A reusable read shared by components | a new named entry in the `useSupabaseData` registry (`app/composables/data.js`) |
| A one-off read in a component that already uses `useLazyAsyncData` | `useLazyAsyncData` with a unique, stable key (match the surrounding file) |
| The data source for `TableData` (server pagination/filter/sort) | `queryGetter` returning a Supabase query builder |
| Anything needing secrets, service role, Steam, or admin rights | `supabase.functions.invoke('<function>')` |

`useSupabaseData(name, params, options)` entries define `key(params)`, an async `handler(params, ctx)`, `cache`, optional `deep`, and optional `defaultOptions`; it wraps `useAsyncData` via `createUseAsyncData` with `{ lazy: true, server: false, dedupe: 'defer' }`. `deep` is opt-in per source (only for data mutated in place). Params may be refs/getters and are resolved reactively; cached sources only reuse payload data for the initial fetch, so `refresh()` always hits the handler.

```js
const { data: counts, refresh } = useSupabaseData('vault-counts');
```

- Add new server reads as registry entries instead of ad-hoc fetches.
- Keys must be stable and user-scoped when the data is user-specific; the auth store calls `clearNuxtData()` on login/logout so caches cannot leak between sessions. Do not bypass that.
- `new User(id)` works because `useORM()` pre-binds the Supabase client; that is the default. Passing a client (`new Trade(supabase, id)`) is supported when a component already holds one, but do not create a second client.

## Tables

`TableData` is generic; `TableApps` and `TableCollections` wrap it.

- Pass `queryGetter` (a Supabase query builder with filters applied) and `headers`.
- Joined columns use `` `${Entity.table}.${Entity.fields.x}` `` in both the header `value` and the slot name (`#[`item.${...}`]`).
- Use `map-item` for async per-row transforms (e.g. decrypting vault values) and `Entity.labels`/`Entity.fields` instead of hard-coded strings.
- `filters-in-url`, `sort-in-url`, `filters-in-header` and `quick-filters` (`{ fields: [{ field, operation, value }] }`) sync table state to the query string; without `filters-in-url` dialog and quick filters stay local to the table instance. `useTablesStore` persists sort and page size.
- PostgREST constraints: a column used in an embedded filter must be included in the `!inner` projection, and top-level `order` cannot target an embedded relation's column — sort on parent columns.
- `TableApps` needs `collection-owner-id` and `collection-type="tradelist"` whenever it runs inside a collection context: those props enable virtual `added_at`/`quantity` columns, optional sortable tag columns (`expiry`, `priority`, `playtime`), `stock_tags` embedding, tag filters, quick filters, and the shared `get_collection_filtered_apps` tag sorting RPC. `quantity` is hidden outside tradelists; tag columns only show when their definition is valid for the collection type.

## Tags and regions

- Canonical tag definitions live in `supabase/functions/_entities/Tag.js` (`Tag extends Entity`, accessed via `useORM()`) and are persisted in `public.tags`; read them from `useTagsStore()` (`resolveTag`, `getBySlug`, `getById`) or `Tag.getBySlug`, never duplicate tag slugs/titles. Use `Tag.resolveValue` / `Tag.fromTypedRow` (accepting camelCase or snake_case) and `Tag.toTypedColumns` instead of hand-mapping the four typed columns; every tag has a `private` flag.
- Collection views and editors resolve effective tradelist hierarchy context through `useCollectionContext()` so client tag/stock scope matches `get_collection_filtered_apps`.
- Use `DialogTag` (`mode` `collection`/`vault`/`import`, plus `defer` staging) for all tag editing and `AppTagChips` (`hover-add` when revealed on parent hover) for display. `TableApps` tag editing inside `CollectionEdit` stages edits via `tag-submit`; `defer` payloads carry `appIds`, `tagId`, `slug`, `scope`, `value`, `private`, `target`, and `previous`. Tag edits require an explicit Add/Save (including boolean tags); the privacy switch is always shown as “Hidden from other users”.
- Quick filters and vault entry tag filters share `SChipFilters`/`SQuickFilters` slide-chip UI; keep tag filter operators aligned with field filters (booleans use `equals` Yes/No).
- Vault-derived stock tags are read-only except count/delivery privacy; vault tags edit via `VaultEntry` group methods (`vaultGroupId`). Vaultless/manual stock tags edit via `Collection.saveAppTags` / `Collection.stockTags` (`source: 'manual'`). Never write `stock_tags` containing vault-backed apps from manual UI code.
- Import tags come from `useImportTags()` (`barterTagsToTags`, `getTitleTags`, `getItemTags`, `saveImportTags`); vault import splits tags between `VaultEntry.addValues` (vault types) and collection/stock rows.
- Region lock tokens and compatibility warnings live in `supabase/functions/_helpers/region.js` and are accessed in the client via `useRegions()` (`evaluateCopyRegion`, `getRegionLabel`, `getRegionWarning`, `getRegionTokenOptions`) across `InputRegionLock`, trade edit/view, vault selector, and filters.

## Pages and components

- `<script setup>` order: imports, props/globals/composables, logic, then page metadata (`title`, `breadcrumbs`, `useSeoMeta`, `definePageMeta`, `useHead`). Longer pages keep metadata at the end; several short pages (`apps`, `collections`, `privacy`, `terms`) declare it first — follow the file you are editing.
- Page chrome: `<s-page-content :breadcrumbs="breadcrumbs">` with `#actions`/`#breadcrumbs` slots. Shared primitives use the `S` prefix; domain components live in `app/components/<Domain>/`.
- Component tags are kebab-case (`<table-data>`, `<s-page-content>`).
- For a new external link that should open in a new tab, call `navigateTo(url, { external: true, open: { target: '_blank' } })` from a handler in `<script setup>`. Some existing code still uses `window.open` (`TableData` row links) or a raw `<a href>` for non-HTTP schemes (`steam://` in `DialogConnectDiscord`); follow the surrounding file.
- Protected pages: `definePageMeta({ middleware: 'authenticated' })`. Auth redirects live in `app/middleware/*`, not the Supabase module (`redirect: false`).
- Guided tutorial: steps, copy, routes, and `data-tour` selectors live in `app/assets/js/tutorial.js`; keep them in sync when changing targeted controls or routes. Progress is `preferences.tutorialStep` (0/unset = offer, positive = step, -1 = done, -2 = skipped). Keep `driver.js` and its CSS lazy-loaded.
- User feedback: `snackbarStore.set('success' | 'error' | 'warning' | 'info', message)` (the default type is `info`). Messages are rendered as inline markdown (sanitized), so plain URLs in them become clickable links.
- Never pass raw or markdown-derived HTML straight to `v-html`; sanitize it with DOMPurify (`DOMPurify.sanitize`) before rendering.
- Dialogs: use `<s-dialog>` (a `v-dialog` wrapper) and control it with `useDialog('<ref>')` (`app/composables/dialog.js`) — `open`/`close`/`toggle`, `loading`, `onSubmit` feedback and `autoOpen`. Never open a dialog during setup: Vuetify's `block` scroll strategy throws when the overlay root does not exist yet.
- URL-backed UI state: `useSearchParam(key, default, { get, set })`.
- Vault values are only readable while the vault is unlocked (`useVaultSecurity().isUnlocked`); handle the masked/locked state, never persist the raw password or private key, and let `useVaultSecurity()` own unlock/lock/expiry state.

## Style: only the non-obvious parts

Follow `DESIGN.md` for visual tokens, shared primitives, and component/dialog patterns. ESLint enforces formatting: 2-space indent, single quotes, semicolons, no trailing commas, arrow functions (`const fn = () => {}`), alphabetical attributes, one attribute per line, `script` → `template` → `style`.

Non-obvious traps:

- `no-console` allows only `warn`, `error`, `info`.
- `vuetify/no-deprecated-props` is intentionally disabled because it flags props the installed Vuetify still supports (e.g. `show-arrows`). Fix real deprecations with documented Vuetify 3 equivalents (`offset-y` → `location` + `offset`, snackbar slot `action` → `actions` with `isActive`) instead of deleting the feature or hiding it behind `v-bind`. Some older menus still use `offset-y`; migrate them when you touch them.

## Workflows

**Add a page**

1. Create `app/pages/<path>.vue` (nested folders create nested routes).
2. Add `<script setup>` metadata using the placement convention above, and wrap content in `<s-page-content>`.
3. Add `definePageMeta({ middleware: 'authenticated' })` if it requires login.
4. `npx eslint <file>`.

**Add a data source**

1. Add an entry to the `useSupabaseData` registry in `app/composables/data.js` with a stable `key(params)` and an async `handler(params, ctx)`.
2. Set `cache: true` only when reuse across components is safe; scope keys to the user.
3. Consume it with `useSupabaseData('<name>', params)`; do not create a parallel `useAsyncData` key.
4. `npx eslint app/composables/data.js`.

**Add or rename a column in the UI**

1. Update the entity `fields`, `schema`, and any relation descriptor (root `AGENTS.md`).
2. Update headers/slots using `Entity.fields`/`Entity.table`; add labels via the schema `title`.
3. `npx eslint` the touched files and `npm run build`.

## Definition of done

- `npx eslint <changed files>` passes (or `npm run lint:fix`).
- `npm run build` passes when config, routes, or dependencies changed.
- The affected screen was checked against the local stack.
- No tests exist; do not claim verification you did not run.

## Do's and Don'ts

### Do's

- Prefer the existing data layer (see the table above) over creating a parallel fetch path.
- Unwrap errors with `getErrorMessage` from `app/assets/js/errors.js` (handles `FunctionsHttpError`, `error.cause`, and generic errors), then surface a human-readable message with `snackbarStore.set('error', message)`.
- Use the installed Vuetify 3 API natively; the deprecation traps are covered in Style above.
- Read runtime values (`siteName`, `isProduction`) from `useRuntimeConfig().public` instead of hardcoding them.

### Don'ts

- No TypeScript in app code, and never edit `app/types/database.types.ts` or `.nuxt/**`.
- Do not read `err.message` directly in new components or pages.
- Do not add SSR-only fetching — the app is client-rendered (`ssr: false`).
- Do not re-enable `experimental.entryImportMap` without testing Firefox with extensions, or persist the vault password or private key.

### Ask first

- Changing `TableData` behaviour that other tables depend on.
