-- Vault counts are only synced when vault entries change. Importing an app into
-- a tradelist collection must not overwrite the Count tag derived from duplicates.
drop trigger if exists collection_apps_after_insert_vault_count on public.collection_apps;
drop function if exists public.collection_apps_sync_vault_count();
