-- Key groups: entries created from the same key (one per app it activates) share a group.
alter table public.vault_entries add column group_id uuid not null default gen_random_uuid();

comment on column public.vault_entries.group_id is 'Identifies the key; entries created from the same key share a group';

create index if not exists vault_entries_group_id_idx on public.vault_entries (group_id);

create or replace function public.vault_entries_prevent_changes()
returns trigger
set search_path = ''
as $$
begin
  if new.id != old.id or new.user_id != old.user_id or new.app_id != old.app_id or new.trade_id != old.trade_id or new.group_id != old.group_id then
    raise exception 'Cannot change id, user_id, app_id, trade_id, or group_id';
  end if;
  return new;
end;
$$ language plpgsql security invoker;

create or replace function public.vault_entries_delete_group()
returns trigger
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  delete from public.vault_entries
  where group_id = old.group_id
    and user_id = old.user_id
    and id <> old.id;

  return null;
end;
$$ language plpgsql security invoker;

drop trigger if exists vault_entries_delete_group_trigger on public.vault_entries;
create trigger vault_entries_delete_group_trigger
after delete on public.vault_entries
for each row
execute function public.vault_entries_delete_group();

create or replace function public.is_sent(ve public.vault_entries)
returns boolean
set search_path = ''
as $$
  select
    -- if not traded yet, it's also not sent
    case
      when ve.trade_id is null then false
      -- exists a trade_app row for this trade where an entry of the same key group is assigned
      when exists (
        select 1
          from public.trade_apps ta
          join public.vault_entries assigned on assigned.id = any(ta.vault_entries)
         where ta.trade_id = ve.trade_id
           and ta.user_id = (select auth.uid())
           and assigned.group_id = ve.group_id
      ) then true
      else false
    end
$$ language sql stable security invoker;

create or replace function public.trades_validate_status_change()
returns trigger
set search_path = ''
as $$
begin
  -- Status change validations
  if new.status != old.status then
    case new.status
      when 'aborted' then
        if old.status != 'accepted' then
          raise exception 'Can only abort accepted trades';
        end if;
      when 'accepted' then
        if old.status != 'pending' or (select auth.uid()) != new.receiver_id then
          raise exception 'Only receiver can accept pending trades';
        end if;
      when 'declined' then
        if old.status != 'pending' or (select auth.uid()) != new.receiver_id then
          raise exception 'Only receiver can decline pending trades';
        end if;
      when 'completed' then
        if old.status not in ('accepted', 'pending') then
          raise exception 'Trade cannot be completed yet.';
        end if;

        -- Enforce both vaultless flags to be equal.
        if coalesce(new.sender_vaultless, false) <> coalesce(new.receiver_vaultless, false) then
          raise exception 'Both sides must agree to do this trade off-platform or not.';
        end if;

        -- Disallow trades where neither side has any selected trade apps.
        if coalesce(new.sender_total, 0) = 0
          and coalesce(new.receiver_total, 0) = 0 then
          raise exception 'At least one side must have an app selected.';
        end if;

        -- If both are false then check that all selected trade apps from sender have a valid vault entry assigned.
        if coalesce(new.sender_vaultless, false) = false and exists (
          select 1
          from public.trade_apps ta
          where ta.trade_id = new.id
            and ta.user_id = new.sender_id
            and ta.selected = true
            and (
              ta.vault_entries is null
              or array_length(ta.vault_entries, 1) = 0
              or exists (
                select 1
                from unnest(ta.vault_entries) as x(vault_entry_id)
                left join public.vault_entries ve on ve.id = x.vault_entry_id
                where x.vault_entry_id is null
                   or ve.id is null
                   or ve.app_id is null
                   or ve.app_id <> ta.app_id
                   or ve.user_id <> ta.user_id
                   or (ve.trade_id is not null and ve.trade_id <> new.id)
              )
            )
        ) then
          raise exception 'Sender has invalid vault entries assigned. Please re-assign the vault entries.';
        end if;

        -- If both are false then check that all selected trade apps from receiver have a valid vault entry assigned.
        if coalesce(new.receiver_vaultless, false) = false and exists (
          select 1
          from public.trade_apps ta
          where ta.trade_id = new.id
            and ta.user_id = new.receiver_id
            and ta.selected = true
            and (
              ta.vault_entries is null
              or array_length(ta.vault_entries, 1) = 0
              or exists (
                select 1
                from unnest(ta.vault_entries) as x(vault_entry_id)
                left join public.vault_entries ve on ve.id = x.vault_entry_id
                where x.vault_entry_id is null
                   or ve.id is null
                   or ve.app_id is null
                   or ve.app_id <> ta.app_id
                   or ve.user_id <> ta.user_id
                   or (ve.trade_id is not null and ve.trade_id <> new.id)
              )
            )
        ) then
          raise exception 'Receiver has invalid vault entries assigned. Please re-assign the vault entries.';
        end if;

        -- If both are false then check that all assigned vault entries have a value for both sender and receiver.
        if coalesce(new.sender_vaultless, false) = false and exists (
          select 1 from public.vault_entries ve
          join public.trade_apps ta on ve.id = any(ta.vault_entries)
          where ta.trade_id = new.id
            and ta.selected = true
            and ve.trade_id is null
            and (
              not exists (
                select 1 from public.vault_values vv
                where vv.vault_entry_id = ve.id
                  and vv.receiver_id = new.sender_id
              ) or
              not exists (
                select 1 from public.vault_values vv
                where vv.vault_entry_id = ve.id
                  and vv.receiver_id = new.receiver_id
              )
            )
        ) then
          raise exception 'One or more assigned vault entries are not ready to be sent.';
        end if;

        -- Check that assigned vault entries for selected trade apps don't already have a trade assigned.
        if coalesce(new.sender_vaultless, false) = false and exists (
          select 1 from public.vault_entries ve
          join public.trade_apps ta on ve.id = any(ta.vault_entries)
          where ta.trade_id = new.id
            and ta.selected = true
            and ve.trade_id is not null
        ) then
          raise exception 'One or more assigned vault entries are already linked to another trade.';
        end if;

        -- Check that for each selected trade_app, the number of distinct vault_entries matches total.
        if coalesce(new.sender_vaultless, false) = false and exists (
          select 1 from public.trade_apps ta
          where ta.trade_id = new.id
            and ta.selected = true
            and ta.vault_entries is not null
            and array_length(array(select distinct unnest(ta.vault_entries)), 1) != ta.total
        ) then
          raise exception 'Each selected trade app must contain the expected number of unique vault entries.';
        end if;

        -- Verify that the count of selected sender trade apps equals the expected sender_total.
        if (
          select count(*)
          from public.trade_apps
          where trade_id = new.id
            and user_id = new.sender_id
            and selected = true
        ) != coalesce(new.sender_total, 0) then
          raise exception 'The sender does not have the required number of selected apps.';
        end if;

        -- Verify that the count of selected receiver trade apps equals the expected receiver_total.
        if (
          select count(*)
          from public.trade_apps
          where trade_id = new.id
            and user_id = new.receiver_id
            and selected = true
        ) != coalesce(new.receiver_total, 0) then
          raise exception 'The receiver does not have the required number of selected apps.';
        end if;
      else
        raise exception 'Invalid status change';
    end case;
  end if;
  return new;
end;
$$ language plpgsql security definer;

create or replace function public.trades_handle_completed()
returns trigger
set search_path = ''
as $$
declare
  v_new_vault_entry public.vault_entries%rowtype;
  v_vault_entry public.vault_entries%rowtype;
  v_user_id uuid;
  v_app_id integer;
  v_master_tradelist_id text;
  v_count integer;
  v_selected_apps integer[];
  v_group_ids uuid[];
  v_group_id uuid;
  v_new_group_id uuid;
  v_entry_ids uuid[];
  v_entry_id uuid;
begin
  -- Skip if the trade is not completed, we are done
  if new.status != 'completed' then
    return new;
  end if;
  -- We assume that the trade is valid (checked in the status change trigger)

  -- Vault entries are only exchanged when both sides trade on-platform
  if new.sender_vaultless = false then
    -- A key is a group of entries, one per app it activates. Every key with an
    -- entry assigned to a selected app is exchanged as a whole.
    select coalesce(array_agg(distinct ve.group_id), '{}'::uuid[])
    into v_group_ids
    from public.trade_apps ta
    join public.vault_entries ve on ve.id = any(ta.vault_entries)
    where ta.trade_id = new.id
      and ta.selected = true
      and ta.vault_entries is not null
      and ve.trade_id is null;

    foreach v_group_id in array v_group_ids loop
      select coalesce(array_agg(id), '{}'::uuid[])
      into v_entry_ids
      from public.vault_entries
      where group_id = v_group_id
        and trade_id is null;

      if array_length(v_entry_ids, 1) is null then
        continue;
      end if;

      -- The received entries of a key share a new group
      v_new_group_id := gen_random_uuid();

      foreach v_entry_id in array v_entry_ids loop
        select * into v_vault_entry from public.vault_entries where id = v_entry_id;

        -- Create new vault entry
        insert into public.vault_entries (
          user_id,
          type,
          app_id,
          trade_id,
          group_id
        ) values (
          case
          when v_vault_entry.user_id = new.sender_id then new.receiver_id
          else new.sender_id
          end,
          v_vault_entry.type,
          v_vault_entry.app_id,
          new.id,
          v_new_group_id
        ) returning * into v_new_vault_entry;

        -- Copy vault value from the key to the new entry. Every entry of a
        -- group holds the same key, so any value of the group will do.
        insert into public.vault_values (
          vault_entry_id,
          receiver_id,
          value
        )
        select
          v_new_vault_entry.id as vault_entry_id,
          receiver_id,
          value
        from public.vault_values
        where vault_entry_id = any(v_entry_ids)
          and receiver_id = v_new_vault_entry.user_id
        limit 1;

        -- Update the original entry with the completed trade ID (marking it as sent)
        update public.vault_entries
        set trade_id = new.id
        where id = v_vault_entry.id;
      end loop;
    end loop;

    -- Sync master tradelists for both users
    for v_user_id in select unnest(array[new.sender_id, new.receiver_id]) loop
      -- Get all apps of the keys this user traded away in this trade
      select array_agg(distinct ve.app_id) into v_selected_apps
      from public.trade_apps ta
      join public.vault_entries assigned on assigned.id = any(ta.vault_entries)
      join public.vault_entries ve on ve.group_id = assigned.group_id
      where ta.trade_id = new.id
        and ta.selected = true
        and ta.user_id = v_user_id
        and ve.user_id = v_user_id;

      if v_selected_apps is not null then
        -- Find the user's master tradelist
        select id into v_master_tradelist_id
        from public.collections
        where user_id = v_user_id and master = true and type = 'tradelist';

        if v_master_tradelist_id is not null then
          -- For each app, check if user has any more available in their vault
          foreach v_app_id in array v_selected_apps loop
            select count(*) into v_count
            from public.vault_entries
            where user_id = v_user_id
              and app_id = v_app_id
              and trade_id is null;

            if v_count = 0 then
              -- Remove from master tradelist if collection_apps entry is of type 'sync'
              delete from public.collection_apps
              where collection_id = v_master_tradelist_id
                and app_id = v_app_id
                and source = 'sync';
            end if;
          end loop;
        end if;
      end if;
    end loop;
  end if;

  perform public.trades_sync_collections(new.id);

  return new;
end;
$$ language plpgsql security definer;
