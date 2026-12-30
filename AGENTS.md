# AGENTS.md

SteamKey.Trade is a community platform for trading Steam product keys. Users keep keys in an encrypted vault, build collections (library, wishlist, tradelist, blacklist), and trade with each other. A Nuxt 4 SPA talks directly to Supabase (Postgres, Auth, Storage, Realtime) under RLS; Deno edge functions handle login, Steam/GG.deals ingestion, sync, and privileged operations.

This file covers shared setup, the shared ORM, git, boundaries, and what "done" means. Two focused files add area rules:

- `app/AGENTS.md` — Nuxt/Vue/Vuetify client.
- `supabase/AGENTS.md` — database, schemas, migrations, SQL, edge functions.

Agents combine this file with the nearest area file. If they disagree, the area file and explicit user instructions win.

## Setup

Prerequisites: Node.js 24 (also enforced by `engines`), Docker, npm. Keep `vuetify` on 3.x and `cropperjs` on 1.6.x: their next majors are rewrites.

```bash
npm install                        # runs nuxt prepare via postinstall
npm run supabase:start             # local Supabase stack in Docker
# copy .env.example -> .env.local; fill SUPABASE_URL and SUPABASE_KEY from `npx supabase status`
# copy supabase/.env.example -> supabase/.env.local (edge function secrets)
npm run dev:local                  # Nuxt dev server + edge function watcher
```

Local endpoints: Nuxt `:3000`, Supabase API `:54321`, Postgres `:54322`, Studio `:54323`, Inbucket (mail) `:54324`.

Environment files:

- `.env.local` — local client config copied from `.env.example` (`HOST`, `PORT`, `SITE_NAME`, `SITE_URL`, `SITE_DESCRIPTION`, `SUPABASE_URL`, `SUPABASE_KEY`).
- `.env.prod` — production client config used by `npm run dev:prod`.
- `supabase/.env.local` / `supabase/.env.prod` — function secrets.

## Commands

| Command                                                | What it does                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------- |
| `npm run dev:local`                                    | Edge functions watcher + Nuxt dev server.                                 |
| `npm run dev:prod`                                     | Nuxt dev server against the **live** database (read-only use).            |
| `npm run lint`                                         | `eslint .` + `supabase db lint`; requires the local stack.                |
| `npm run lint:fix`                                     | `eslint . --fix`.                                                         |
| `npx eslint <path>`                                    | Lint a single file or folder while iterating.                             |
| `npm run build` / `npm run start`                      | Production build / serve (Nitro `cloudflare-pages`).                      |
| `npm run generate` / `npm run preview`                 | Static generation / preview.                                              |
| `npm run supabase:start` / `stop` / `status` / `reset` | Local stack lifecycle; `reset` replays migrations and seed.               |
| `npm run supabase:diff`                                | `stop` → `db diff -f patch` → `start`; regenerates a migration. Slow.     |
| `npm run supabase:pull` / `push`                       | Pull local schema changes / apply migrations locally.                     |
| `npm run supabase:types`                               | Regenerate `app/types/database.types.ts`.                                 |
| `npm run supabase:seed`                                | Seed local users, apps, tags, collections, and a pending trade for e2e.   |
| `npm run supabase:dump`                                | Dump remote data to `supabase/seed.sql` and local schema.                 |
| `npm run supabase:deploy`                              | Deploy functions, secrets, and migrations to production.                  |
| `npm run deploy`                                       | `git:merge` (merge `develop` into `master`, push) then `supabase:deploy`. |
| `npm run cache:clear`                                  | Delete `.nuxt` and `node_modules/.cache`.                                 |

There is **no test framework and no test script**. Do not run `npm test`.

Migrations are always named `patch`: `npx supabase migration new patch` generates `<UTC timestamp>_patch.sql`, or use `npm run supabase:diff`. The two earliest migrations are historical exceptions. Never invent descriptive suffixes; see `supabase/AGENTS.md`.

## Local testing

`/login` always redirects to Steam OpenID, so it is unusable in a browser test. Authenticate a Playwright context with a seeded user instead:

1. Have the stack running: `npm run supabase:start` and `npm run dev:local`. Use `http://localhost:3000` (not `127.0.0.1:3000`).
2. `npm run supabase:seed` creates two users, apps, collections, and a pending trade, then prints JSON with `tradeId`, `tradeUrl`, and `sender`/`receiver` `{ id, steamId, email, tokenHash }`. It is safe to re-run on an already seeded stack.
3. Open any unprotected page in a fresh context, exchange the token hash for a session in the page, and save the resulting storage state:

```js
const context = await browser.newContext();
const page = await context.newPage();
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
await page.evaluate(async (tokenHash) => {
  // Available once the SPA has mounted; `#__nuxt.__vue_app__` reaches the same instance.
  const supabase = window.useNuxtApp().vueApp.config.globalProperties.$supabase.client;
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error) throw error;
}, tokenHash);
const storageState = await context.storageState();   // holds the `sb-*-auth-token` cookie
```

4. `browser.newContext({ storageState })` is now authenticated; protected routes and the seeded trade load as that user.

- Token hashes are single-use and short-lived. Re-run `npm run supabase:seed` before each run and use the new `tokenHash`.
- Don't open `/login` in a test and don't hand-craft auth cookies. Unauthenticated visits to protected routes redirect to Steam; `verifyOtp` writes the cookies for you.
- `admin.generateLink({ type: 'magiclink' })` `action_link` is not usable here: the client uses PKCE flow and rejects the hash redirect.
- Known local blocker: replaying migrations from scratch (`npm run supabase:reset`) fails on the `auth.sessions` index in `20260404192423_patch.sql` (`must be owner of table sessions`). Don't rewrite applied migrations to work around it; seed an already-started stack instead.
- When the change can be exercised through the UI (including database or schema changes testable via the frontend), open or leave a Playwright session on the relevant page so the user can inspect the work once done.

## Shared architecture: the ORM

The entity layer lives in `supabase/functions/_entities/*` and is used by **both** the browser and edge functions. `app/composables/orm.js` wraps each class so the Supabase client is pre-bound:

```js
const { App, Collection, Review, Trade, TradeMessage, User, VaultEntry } = useORM();
const user = new User(userId);     // client-bound (browser)
await user.load();
```

In edge functions the same classes are constructed with an explicit client: `new User(supabaseAdmin, userId)`.

When writing a raw Supabase PostgREST SDK query (`supabase.from(...)`), consider whether it belongs in the ORM as an entity method or static first. Add it there when the query fits naturally and is reusable (e.g. `Collection.filterAppIds`, `Collection.getTags`), rather than duplicating query knowledge across components and edge functions.

`BaseEntity` behaviour that is easy to get wrong:

- `fields` maps camelCase properties to snake_case columns. Every key becomes a tracked instance property; **assigning a property missing from `schema.properties` throws**.
- `schema` is the Ajv validation schema and the source of UI `labels` (`title`) and `descriptions`. Keep titles/descriptions meaningful — tables and forms read them.
- Lifecycle: `new Entity(idString)` is an existing, unloaded row; `new Entity({ ... })` without `id` is new; `load()` throws for new entities; `save()` sends only dirty fields and no-ops when nothing changed; `delete()`, `toObject()`.
- Statics: `query(client, filters)` takes Supabase builder calls, e.g. `[{ filter: 'eq', params: [User.fields.steamId, id] }, { filter: 'limit', params: [10] }]`; also `create`, `update`, `delete`, `fromDB`, `toDB`.
- Metadata: `table`, `fields`, `labels`, `descriptions`, `icons`, `colors`, `enums`, `shortLabels`.
- Relation descriptors such as `User.statistics`, `User.preferences`, `Collection.apps`, `Collection.relations`, `Trade.apps`, `Trade.activity`, `Trade.views`, `VaultEntry.values` are `{ table, fields }` and are referenced as `` `${Entity.relation.table}.${Entity.relation.fields.x}` `` in select strings and filters.

**Master collections cache (`useCollectionsStore`)**

`library`/`wishlist`/`tradelist`/`blacklist` hold the app IDs of the four master collections, including their subcollections. Do not cache master membership anywhere else: the store subscribes to its own `collections` rows on Realtime, and `touch_master_collections` bumps `updated_at` on every ancestor master whenever `collection_apps` or `collection_relations` change, so changes made elsewhere (trades, vault deletions, automatic Steam syncs, other tabs) reach it too. Master collections are only ever demoted, never deleted, so every change is an insert or update. Arrays are kept in `shallowRef`s with computed `Set`s for O(1) lookups and the store is unpersisted so huge collections do not bloat `localStorage`.

**Instant trade matching (`User.findMatches` / `public.matches`)**

- `public.matches` (`supabase/schemas/public/matches.sql`) stores one pre-flattened row per user with sorted, deduplicated public `tradelist` and `wishlist` `integer[]` sets (both excluding the user's full master `blacklist` hierarchy by resolving only blacklist collection IDs and probing the `collection_apps` PK `(collection_id, app_id)` via `EXISTS`/`NOT EXISTS` — no full-blacklist JSON round-trips — so blacklist takes precedence over wishlist/tradelist) and partial `intarray` `gin__int_ops` GIN indexes. Statement-level triggers on `collection_apps` apply incremental `intarray` union/difference for direct master writes (direct master `blacklist` inserts apply a fast `intarray` subtraction delta; falling back to recursive `refresh_user_matches` for subcollections, master-flag, or privacy changes), with supporting triggers on `collection_relations`, `collections`, and `users`, excluding `private` subcollections at every tradelist/wishlist node.
- `public.find_matches` (`security invoker`) computes matches on the fly against `public.matches`, `public.users`, `public.preferences`, `public.user_statistics`, and `public.trade_partners` — supporting `mutual`/`partial`/`all` modes, dual implied `have`/`want` app filters, custom wishlist collection selection (resolved under caller RLS and blacklist-filtered), region and Discord-notifiable filters, and sorting by `last_active`, `completed_trades`, or `match_score`; blacklist lookups are skipped when no custom wishlist or `have`/`want` filter is passed. Do not reintroduce client-side user-batch scanning or `localStorage` match caches.
- `trade_apps_validate_blacklist` rejects `trade_apps` inserts when the app is in the other trade participant's blacklist hierarchy (resolving only blacklist collection IDs and probing `collection_apps` PK `(collection_id, app_id)` via `EXISTS`), including private subcollections. `TradeEdit` aligns with it: `TableApps` hides partner-blacklisted apps server-side via `<table-apps :exclude-collections>` (1 collection UUID) and sends AppID array filters (`onlyApps`, `excludeApps`, `includeApps`, `selectedOnly`) in `get_collection_filtered_apps`'s POST body rather than GET URLs; `TradeEdit` checks only `selectedApps` via `Collection.getMasterCollectionsApps(..., ['blacklist'], appIds)`.

**App title search (`App.search` / `useSearchApps`)**

- `public.search_apps` is the single ranking entry point. It normalizes titles (lowercase, `unaccent`, punctuation to spaces, letter/digit boundaries split, multi-character roman numerals folded), resolves a bare numeric query as an AppID first, and otherwise retrieves candidates with a GiST trigram KNN scan (`idx_apps_search_trgm`). `confidence` is title similarity in `[0, 1]`; review popularity (`wilson_score`) is only a tie-breaker.
- Exact normalized copies score `1`. Prefix scores use the token ratio, so the shortest completion wins over DLC/soundtracks, and long-token typos are tolerated via `fuzzystrmatch`. The client maps scores to `App ID match`, `Exact match`, `Strong match`, `Likely match`, or `Weak match` via `getMatchQuality` in `app/composables/search-apps.js`; render the label with the descriptor's `color` (for example `text-${quality.color}`) and do not reintroduce percentage displays based on review counts.
- Numeric queries keep the AppID hit and still return title matches (for games whose name looks like an AppID).
- Whenever the top results are tied, several distinct apps are exact matches, or the best match is weak, preselect nothing and keep `Save`/continue disabled until the user chooses. This applies to `DialogMatchApps` and the vault import cards; do not silently fall back to the first result.

**Import tags (`useImportTags`)**

- Always search the title as imported. A trailing annotation must never be stripped before the search, or titles that contain it lose their match.
- A note (`Game (Asia)`, `Game - May Keep`) only becomes a `Note` tag when the matched app is named after the remainder, so titles like `Railway Islands - Puzzle` keep their name. Pass the matched title; `getTitleTags` ignores the annotation otherwise.

**Add or rename a column (spans both runtimes):**

1. Change the declarative schema and RLS in `supabase/schemas/**`.
2. Generate and review a `patch` migration; apply it locally.
3. Update the entity `fields`, `schema`, and any relation descriptor.
4. Regenerate types when needed: `npm run supabase:types`.
5. Update the UI that reads the field (headers, slots, labels, forms).
6. Validate: `npm run lint` and `npm run build`.

## Shared behaviour: auth and the vault

- Login is Steam OpenID → `login` edge function → `supabase.auth.verifyOtp({ token_hash, type: 'email' })`. Redirects are handled by Nuxt middleware (`supabase.redirect: false`); the intended path is stored as `auth.fromPath`. Protected pages use `definePageMeta({ middleware: 'authenticated' })`.
- `useAuthStore` holds the user, preferences, notification count, and `fromPath`; it never stores vault secrets (legacy persisted passwords are scrubbed on load). `app/plugins/02.auth.js` forwards `onAuthStateChange`; the store clears Nuxt data so per-user caches do not leak, locks the vault on logout, and restores the remembered vault key on session load.
- Vault values are encrypted in the browser; the server only stores ciphertext. `useVaultSecurity()` (`app/composables/vault-security.js`) owns the shared unlock state and vault crypto: the raw password is never stored or sent, and the unwrapped private key only lives in memory while unlocked or as a non-extractable key in IndexedDB when remembered. The RSA private key is encrypted with the vault password in `credentials`; the public key lives on the user. Legacy credentials (version 1, no salt) must keep decrypting silently; never prompt or reset legacy users, they upgrade when changing their password. New credentials use a per-user salt and AES-256-GCM. The optional `hint` is stored unencrypted and visible to database administrators. Changing the password re-wraps the same private key. `reset_vault` is a privileged RPC; after it succeeds the client clears the public key, locks the vault, and calls `clearNuxtData()`.
- The vault page mirrors its management and add-entries dialogs in the `action` query parameter (`manage`/`add`).
- Vault entries stay per-app. A key that activates several apps is stored as one entry per app sharing a `group_id` (a lone entry is a group of one): deleting any entry deletes its group, and trade completion exchanges every entry of a group as a whole. `VaultKeyApps` (app picker and split header) is shared by the Add Vault Entries dialog and the vault import cards, and `DialogVaultSelector` keeps rows of a grouped key in sync.

## Shared behaviour: the third-party API and MCP

- The `api` edge function (`verify_jwt = false`) proxies PostgREST under the key owner's RLS-scoped session. API keys are personal, hashed (`api_keys.key_hash`), managed through `create_api_key`/`list_api_keys`/`revoke_api_key` (owner-guarded RPCs; direct table access is denied). Raw keys (`skt_...`) are shown once in Settings (`UserApiKeys.vue`).
- Accept keys via `X-API-Key` (primary), `Authorization: Bearer` (alias), or `?key=` (fallback for all methods; never forwarded to PostgREST; conflicting values reject with 400). Never log or echo keys.
- Gateway endpoint: `${SUPABASE_URL}/functions/v1/api/<postgrest-path>`; it mints/caches the owner's user session internally, blocks internal/service-role RPCs, and validates PostgREST-safe paths. `reset_vault` is also blocked on the gateway (destructive website-only RPC).
- `api-docs` serves the rewritten PostgREST OpenAPI spec (public gateway server/basePath, operation summaries/IDs, Scalar tag groups, internal paths filtered) for the Scalar reference at `/docs`. `api-docs` uses `serveHttp(handler, { methods: ['GET'] })` from `_helpers/edge.js`; `api` uses `serveHttp(handler)` (default gateway methods). `mcp` stays on `Deno.serve` for stateless Streamable HTTP with `search` (operation search incl. body args) and `call` tools using `@modelcontextprotocol/server` + `zod`.
- Keep the shared helpers in `supabase/functions/_helpers/api.js` (gateway auth, path validation/blocklist, session minting, PostgREST proxy), `cors.js` (CORS headers/responses), `openapi.js` (spec rewrite, hidden paths, MCP operation search), `github.js` (GitHub App config, installation token/cache, issue normalization, attribution formatting), and `crypto.js` (RS256 JWT signing and PEM/PKCS#8 handling); reuse them instead of duplicating logic.
- The `github` edge function (`verify_jwt = false`) exposes the configured repository's issues without GitHub accounts: `list`, `issue`, `vote`, `create`, and `comment` actions; issue data is fetched on demand from GitHub and never cached in Postgres, while `issue_votes` stores site-user upvotes. Configure `GITHUB_APP_ID`, the base64 `GITHUB_APP_PRIVATE_KEY`, optional installation/repo overrides in function secrets, and grant the app repository **Issues: Read & write** (Metadata is implicit).

## Definition of done

- `npx eslint <changed files>` passes (or `npm run lint:fix`).
- `npm run build` passes when client config, routes, or dependencies changed.
- Database/function changes: migrations apply via `push`/`reset`, and `npm run lint` passes with the local stack running.
- The affected screen or function was exercised against the local stack.
- Non-trivial or uncertain changes: run an e2e check with Playwright; ask the user if unsure.
- No tests exist; never claim verification you did not run.

## Boundaries

- ✅ **Always:** read the nearest `AGENTS.md`; read `supabase/schemas/**` instead of migrations; keep schemas, migrations, entities, and UI metadata in sync; verify against the local stack.
- ⚠️ **Ask first:** anything production-facing (`npm run dev:prod` writes, `npm run supabase:deploy`, `npm run deploy`, `git:merge`), destructive SQL, new dependencies (check `package.json` first; browser ones may need `vite.optimizeDeps.include`), and auth/vault changes.
- 🚫 **Never:** commit secrets or real env files (`.env*` except `.env.example`, `supabase/.env*`, `proxies.txt`); hand-edit generated files (`.nuxt/**`, `app/types/database.types.ts`, `supabase/seed.sql`); read migrations to understand the current schema (use `supabase/schemas/**` instead); rewrite an applied migration; disable RLS; use a service-role key in the browser; point development tools at the production database.

## Agent Guidelines

These apply everywhere; `app/AGENTS.md` and `supabase/AGENTS.md` add stack-specific do's and don'ts.

### Do's

- **Plan big tasks with subagents:** break down large tasks and delegate planning or execution to subagents.
- **Reuse and DRY:** reuse existing code before adding new code, and extract shared logic instead of duplicating it.
- **Keep it small:** prefer the simplest implementation that solves the problem.
- **Document what is not obvious:** JSDoc for functions, composables, and complex components.
- **Keep these files current:** update the relevant AGENTS.md and CHANGELOG.md when important conventions, workflows, or architectural changes occur.

### Don'ts

- **No decorative comments:** no `// ---` or visual separator blocks; keep comments functional and brief.
- **No bloat:** no unnecessary variables, helpers, or abstractions.
- **No repetition:** do not duplicate logic or markup.
- **No global pollution:** avoid single-use global variables.

### Iron rule

Be consistent, DRY, reuse wherever possible, minimize bloat and keep the code as simple as possible.

## Git

- `develop` is the working branch; pull requests target `develop`.
- `master` is production. Pushes to `master` apply migrations and deploy functions via GitHub Actions; `npm run deploy` merges `develop` into `master` first.
- Commit messages are short, imperative, sentence-case one-liners with no type prefix (`feat:`/`fix:`) and no trailing period; when the change fixes a GitHub issue, append `(fixes #XXX)` with the issue number, e.g. `Filter vault entries by revealed (fixes #98)`, and use `Minor fix`/`Minor tweak` for trivial changes. Bodies stay empty apart from co-author trailers.

## Changelog

`app/assets/md/CHANGELOG.md` is shown to users on the homepage. Add an entry for notable user-visible changes and fixes; skip internal work, refactors, and docs.

- One short, non-technical bullet per change from the user's point of view: the effect or visible symptom, not the implementation.
- Sentence case, no trailing period, `*` bullets; no issue numbers, markdown links allowed for pages like `[apps](/apps)`.
- Newest release on top under a `## Month Day, Year` heading, usually additions before fixes, matching the phrasing of neighbours.
- Roll several small changes into one bullet, or "Minor optimizations"/"Minor bugfixes"; minor fixes may be omitted.
