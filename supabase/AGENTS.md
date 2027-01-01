# supabase/AGENTS.md

Database and edge-function rules. Read the root `AGENTS.md` first for setup, the shared ORM, and repository-wide boundaries.

Supabase provides Postgres, Auth, Storage, and Realtime. Declarative schemas in `supabase/schemas/**` are the preferred source of truth. Migrations under `supabase/migrations/**` record each change; they are usually generated from the schemas but can also be written by hand. Edge functions are Deno modules in `supabase/functions/**`.

Supabase changes quickly: verify CLI usage with `--help` and consult current docs before implementing. Database commands (`db push`/`pull`/`dump`, `gen types`) target the local stack unless `--remote` is passed, and hosted changes prompt, so unattended runs need `--yes`. Supabase documentation pages can be fetched as Markdown by appending `.md` to the URL.

## Commands

```bash
npm run supabase:start                          # start the local stack (Docker)
npm run supabase:stop                           # stop it
npm run supabase:status                         # status, URLs, and keys
npm run supabase:reset                          # replay migrations + supabase/seed.sql
npm run supabase:diff                           # stop, db diff -f patch, start (slow)
npm run supabase:push                           # apply pending migrations locally
npm run supabase:pull                           # pull local changes, then apply
npm run supabase:types                          # regenerate app/types/database.types.ts
npm run supabase:dump                           # dump remote data / local schema
npm run lint                                    # eslint . + supabase db lint (stack must run)
npx supabase functions serve --env-file ./supabase/.env.local   # functions only
```

Local endpoints: API `:54321`, Postgres `:54322`, Studio `:54323`, Inbucket `:54324`. `supabase functions serve` injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; app-specific secrets live in `supabase/.env.local` (dev) and `supabase/.env.prod` (production). Hosted functions additionally receive `SUPABASE_DB_URL`. Never declare `SUPABASE_*` names in those files: the CLI reserves the prefix and skips them with a warning. Use `npm run dev:local` to run the function watcher and Nuxt in one prefixed terminal.

There is no test runner. Do not run `npm test`.

## Schema and migration workflow

1. Edit the declarative schema in `supabase/schemas/**`. Keep the dependency order in `supabase/config.toml` `[db.migrations].schema_paths` intact: `common.sql` first, `views.sql` after all base tables, and place files that depend on materialized views (such as `matches.sql`) after `views.sql`.
2. Generate the migration: `npm run supabase:diff`, explicitly (`npx supabase stop`, `npx supabase db diff -s public -f patch`, `npx supabase start`), or create a blank one with `npx supabase migration new patch` and write the SQL yourself. If you write SQL by hand, mirror the change in `supabase/schemas/**`.
3. Review the generated SQL for correctness before committing.
4. Apply it locally with `npm run supabase:push` (or `npm run supabase:reset` for a full replay).
5. Regenerate types with `npm run supabase:types` when the schema changed.

Migration naming is fixed: **every new migration is named `patch`**. Create a blank one with `npx supabase migration new patch`; the CLI writes the UTC timestamp and produces `<timestamp>_patch.sql`. `db diff -f patch` does the same. If `supabase db pull` generates another name, rename it to `<timestamp>_patch.sql` before committing. Do not invent descriptive suffixes. The two earliest files (`initial_schemas`, `indexes`) are historical exceptions. Never rewrite a migration that has already been applied or pushed — add a new `patch`.

## RLS and security checklist

- Enable RLS on every `public` table. Use per-action policies named `<table>_<action>` (for example `users_select`, `users_update`); target the roles the action needs (`to authenticated, anon` for public reads, `to authenticated` otherwise). Comment non-obvious policies.
- Write policies with `(select auth.uid())`, not a bare `auth.uid()` per row.
- An `update` policy needs a matching `select` policy, or updates silently affect zero rows.
- Never authorize on user-editable metadata; use `app_metadata`.
- Prefer materialized views (the project pattern, refreshed by `pg_cron` schedules such as `refresh_user_statistics`). Plain views bypass RLS unless created with `security_invoker = true`. Refresh with `refresh materialized view concurrently` when possible; this requires a unique index on plain columns with no predicate or expression, and cron schedules must use the concurrent form.
- Storage upserts require insert + select + update policies; granting only insert makes replacements fail silently.
- Deleting an auth user does not invalidate their JWT; revoke sessions when access must end.
- The `service_role` key never reaches the browser. Only edge functions may use `supabaseAdmin`.

## Privileged functions

Functions prefer `security invoker`. Use `security definer` only when the operation must cross RLS (for example `reset_vault`), and guard it with the caller's identity captured once:

```sql
declare
  v_user_id uuid := auth.uid();
```

Supabase grants `execute` to `anon` and `authenticated` explicitly, so `revoke ... from public` alone leaves `anon` able to call it:

```sql
revoke execute on function public.reset_vault() from public;
revoke execute on function public.reset_vault() from anon;
grant execute on function public.reset_vault() to authenticated;
```

Set `search_path` explicitly and schema-qualify every object inside the function; `security definer` functions use `set search_path = ''`.

Do not expose `security definer` helpers in `public`: anything granted execute to an API role is callable over the Data API with the owner's privileges. Use `security definer` in `public` only for intentional RPCs (for example `reset_vault`), enforce the caller's identity and visibility checks in the body, pin `search_path = ''`, and revoke execute from `public`, `anon`, and `authenticated` before granting only the roles that need it.

## SQL style

- Lowercase keywords; snake_case identifiers; plural tables; singular columns; `_id` for foreign keys.
- Prefer `immutable`/`stable` when accurate. Inside functions/RPCs set `search_path` explicitly and schema-qualify (`public.`); schema files and materialized views may use unqualified names because `schema_paths` controls creation order.
- Add a table comment and comment destructive statements or non-obvious triggers.
- Keep queries readable: short queries on a few lines, larger ones with aligned clauses, `as` for aliases, and CTEs when logic becomes complex.

## Edge functions

- One folder per function: `supabase/functions/<name>/index.js`. Register it in `supabase/config.toml` (`entrypoint`, plus `verify_jwt = false` only for functions that authenticate themselves, e.g. `login`). Functions that run only on the VPS (`database-update`, `app-update`, `steam-notify`) are not registered in `config.toml`.
- Prefer Web APIs (`fetch`) over adding a dependency.
- Shared code: `_entities` (ORM classes also used by the client via `@@/supabase/functions/_entities`), `_helpers` (`edge.js`, `cors.js`, `api.js`, `openapi.js`, `supabase.js`, `steamAPI.js`, `updater.js`, `github.js`, `crypto.js`), `_processors` (ingestion steps), `_assets` (static JSON).
- Use `serve(handler, { method, headers })` from `_helpers/edge.js` for JSON edge functions (parses body/query, applies CORS, logs the result, serializes errors) and `serveHttp(handler, { methods, cors })` for the raw Request/Response gateway functions (`api`, `api-docs`). Do not call `Deno.serve` directly except for protocol-specific streaming servers (`mcp`).
- CORS headers live in `_helpers/cors.js` (`CORS_HEADERS` for JSON functions, `API_CORS_HEADERS` for the gateway and MCP), with `jsonResponse`/`withCors` helpers.
- Clients: `supabaseAdmin` (service role, bypasses RLS), `supabaseClient` (anon), `createAuthenticatedClient(req)` (forwards the caller's JWT so RLS applies). Choose deliberately.
- Declare dependencies in `supabase/functions/deno.json` with explicit versions. Some legacy inline `npm:` imports remain (`npm:steam-user/enums/EResult.js`, `npm:error-serializer`, `npm:steam-signin`); move them into the import map when touching them instead of adding more. Node builtins use `node:`.
- Runtime detection: hosted execution is indicated by `SB_EXECUTION_ID`; the same module runs directly on the VPS when it is absent (see the bulk-job bullet). Do not assume `EdgeRuntime` APIs exist outside the hosted runtime.
- `console.log` is allowed in `supabase/functions/**`; elsewhere ESLint only permits `warn`, `error`, `info`.
- `database-update` and `app-update` are cron-style bulk jobs driven by `updater_queue` (`updater_dequeue`/`updater_enqueue`) and the `_processors` pipeline, which returns `{ errors, failed, successful }` per step. They are excluded from Supabase hosting in `config.toml`, run on a VPS, and also detect `SB_EXECUTION_ID` to run directly.
- `app-update` runs four processors (PICS, store details, reviews, GG.deals details), so its summary counts scale by four (`appids.length * 4`). `updater_dequeue(count)` returns explicit `app_update` rows first, then tops up from the app table.
- Processors are either incremental (checkpointed via `getLastCheck`/`updateLastCheck`, e.g. store list and PICS changes) or full reprocesses with no checkpoint (e.g. `steam-plus-one`, `steam-cards`). When adding or converting one, update `database-update/index.js` so matching checkpoint reads/writes are added or removed.
- Steam Web API calls use `steamApiRequest`, which throws on a non-OK `x-eresult`. `42 (NoMatch)` means Steam has no store/review data for that ID — save zeros/empty data, do not report an error. `IUserReviewsService/GetAppReviews` totals are query-scoped, so keep `languages: ['all']`, `review_type: 0`, `purchase_type: 1`, and `num_per_page: 1` when reading totals.

## Workflows

**Add a table or column**

1. Add or change it in the owning `supabase/schemas/public/*.sql` file.
2. Add RLS policies and triggers in the same schema file.
3. Generate a `patch` migration (`npm run supabase:diff`), review it, then `npm run supabase:push` or `npm run supabase:reset`.
4. `npm run supabase:types`, then update the entity `fields`/`schema` in `supabase/functions/_entities` (root `AGENTS.md`).
5. `npm run lint` (local stack running).

**Tags**

`public.tags` materializes the code-owned canonical vocabulary in `supabase/functions/_entities/Tag.js` (`slug` stable/unique, `value_type`, `scope`, `types`, color/icon, `default_private`, `sort_order`). Migrations upsert canonical definitions and map legacy rows; the vocabulary itself is never edited from app code, and clients resolve definitions through `useTagsStore()` / `Tag.getBySlug`. `playtime` values are stored in hours; `must_redeem` is a boolean stock tag. All tag tables (`collection_tags`, `vault_tags`, `stock_tags`) use the shared typed columns `value_number`, `value_date`, `value_text`, `value_texts` plus a per-row `private` flag: collection/vault tags are private to their owner, while public traders see only non-private tags. The client filters pickers with `types` and shares `DialogTag` / `AppTagChips` across collection, vault, and deferred import contexts.

`collection_tags` describes a *collection membership*, so it references `collection_apps (collection_id, app_id)` with `on delete cascade`: tags vanish with the app and a tag can never describe an app that is not in the collection (an insert for a non-member is rejected). Embed them per membership (`collection_apps → tags:collection_tags`) and never per collection: `api.max_rows` (1000) silently truncates a per-collection embed, so apps past the limit render with no tags at all. `collection_apps.added_at` records the added date (wishlist sync backfills Steam's `date_added`; system collections leave it null).

Vault items are grouped by `vault_groups` (one group per physical key, shared by every app it activates) and tagged through `vault_tags` keyed by `vault_group_id`. `stock_tags` is the projection shared by every tradelist of a user, keyed by `(user_id, app_id, tag_id)`: when unspent `vault_entries` exist for an app, `sync_user_app_stock` derives vault `source = 'vault'` rows from unspent entries and their vault tags (triggered on vault entry/tag changes, projecting public copies whenever any public copy exists and owner-only private rollups when all copies are private, preserving owner privacy on count tags and restricting vault-derived edits to vault links); otherwise manual `source = 'manual'` rows are editable from any tradelist, with delivery counts (`steam_key`, `steam_gift`, `bundle_link`, `curator`) rolling into manual `quantity` via `stock_tags_sync_manual_quantity`. Never write `stock_tags` directly from UI code outside the collection/vault entities. Trade completion copies only non-private `vault_tags` to the receiver's new group and (for vaultless trades) decrements the shared manual stock rows; the receiver's received entries keep `trade_id` set per existing vault semantics. `get_combined_tradelist_apps` probes `collection_apps` PKs and `stock_tags` GIN indexes directly (no full-collection scans) to identify multi-app vault groups and shared manual `package_id` groups for automatic sibling selection in the trade editor. `get_collection_filtered_apps` takes `p_tag_filters` (`slug`, `op`, `value`) and `p_sort_by` (`added_at` or `tag:<slug>`) / `p_sort_order`, resolving `stock_tags` for tradelist stock tags and `collection_tags` otherwise via `LEFT JOIN`s under caller RLS; boolean tag filters use `eq`/`neq` with Yes/No values (false matches absent/zero rows). `trade_apps_store_snapshot` stores resolved public tags with `origin` (`vault`/`manual`/`collection`); snapshot updates in `Trade.updateAppSnapshotTags` must refresh `apps`, `selectedApps`, and `mandatoryApps` in trade views.

**Instant matching (`public.matches` / `public.find_matches`)**

`public.matches` (`supabase/schemas/public/matches.sql`, ordered after `views.sql` in `config.toml`) stores one pre-flattened row per user containing their sorted, deduplicated public `tradelist` and `wishlist` `integer[]` sets (excluding the user's master `blacklist` hierarchy by resolving only blacklist collection IDs and probing the `collection_apps` PK `(collection_id, app_id)` via `EXISTS`/`NOT EXISTS` anti-joins instead of `get_master_collections_apps` JSON round-trips) with partial `intarray` `gin__int_ops` GIN indexes. Statement-level transition triggers on `collection_apps` apply incremental `intarray` union (`|`) / difference (`-`) for direct master writes (skipping unchanged writes via `IS DISTINCT FROM` and short-circuiting unattached system collections; direct master `blacklist` inserts use a fast `intarray` subtraction delta) and fall back to recursive recomputation (`refresh_user_matches`) for subcollection, master-flag, or privacy changes while enforcing `not private` at every tradelist/wishlist node; the `collection_apps` stats and wishlist-sync triggers are statement-level too. `public.find_matches` runs as `security invoker` (granted to `authenticated, service_role`) so custom `p_wishlist_collection_id` resolution obeys caller RLS, excludes caller blacklists, and joins `users`, `preferences`, `user_statistics`, and `trade_partners` in one round trip. `trade_apps_validate_blacklist` is a statement-level trigger rejecting inserts of apps in the other participant's blacklist hierarchy via blacklist-collection-ID + `collection_apps` PK probes (including private subcollections).

**API keys, API docs, and MCP**

`public.api_keys` (schema `api_keys.sql`) stores only SHA-256 hashes and a short prefix per user; table grants are revoked from API roles and only `service_role` plus the `security definer` RPCs (`create_api_key`, `list_api_keys`, `revoke_api_key`) access it. `api`, `api-docs`, and `mcp` edge functions are registered with `verify_jwt = false` and authenticate through `_helpers/api.js` (auth, path validation/blocklist, session minting, PostgREST proxy); `cors.js` holds the CORS headers/responses and `openapi.js` rewrites/hides/filters the PostgREST OpenAPI spec and builds the MCP operation index. The gateway mints the owner's session internally (no service-role forwarding to PostgREST), and `api-docs` fetches the raw OpenAPI spec with the service role before rewriting/filtering it. Keep the gateway blocklist, docs filter, and MCP search/call on the same helpers; website-only privileged RPCs (`reset_vault`, `call_edge_function`, `send_discord_notification`) stay blocked on the gateway, and internal-only relations/RPCs (`credentials`, `matches`, `updater_queue`, and utility RPCs like `slugify`) stay hidden from docs/MCP via `HIDDEN_PATHS` in `openapi.js`.

**Add an edge function**

1. Create `supabase/functions/<name>/index.js`.
2. Register it in `supabase/config.toml`; set `verify_jwt = false` only if it authenticates the caller itself.
3. Add any dependency to `supabase/functions/deno.json` with a version.
4. Implement with `serve(...)`, choosing `supabaseAdmin` or `createAuthenticatedClient(req)` explicitly.
5. Test with `npm run dev:local` (or `supabase functions serve`) and invoke it; lint the file.
6. Push to `develop`; deployment happens from `master`.

**Change a processor**

1. Keep the `{ errors, failed, successful }` return shape.
2. Decide incremental vs full reprocess, and update `database-update/index.js` checkpoints accordingly.
3. Update `_processors` and lint: `npx eslint supabase/functions/_processors`.

## Definition of done

- The migration applies cleanly (`npm run supabase:push` or `npm run supabase:reset`).
- `npm run lint` passes with the local stack running (`supabase db lint` is part of it).
- `npx eslint supabase/functions` passes for touched JS.
- The function was invoked (or the query/RLS path was exercised) against the local stack.
- No tests exist; do not claim verification you did not run.

## Do's and Don'ts

### Do's

- Reuse the existing helper, entity, and processor modules instead of reimplementing clients, API helpers, or bulk upserts.
- Throw `Error` with a human-readable message; `serve()` serializes and logs it.

### Don'ts

- No cross-function imports; shared code belongs in `_helpers`/`_entities`.
