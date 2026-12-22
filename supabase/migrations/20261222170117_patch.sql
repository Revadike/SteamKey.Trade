-- Drop the unused pgroonga search indexes and query sanitizer; search_apps
-- now uses the trigram index (idx_apps_search_trgm).
drop index if exists public.idx_apps_search_pgroonga;
drop index if exists public.idx_apps_search_pgroonga_fuzzy;
drop function if exists public.pgroonga_sanitize_query(text);
