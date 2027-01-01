-- Create trade status enum
create type trade_status as enum (
  'pending', 'accepted', 'declined', 'aborted', 'completed'
);

-- Create trade activity type enum
create type trade_activity_type as enum (
  'edited',
  'created',
  'accepted',
  'declined',
  'aborted',
  'completed',
  'disputed',
  'resolved',
  'countered'
);

-- Create trades table
create table trades (
  id uuid primary key default gen_random_uuid(),
  original_id uuid references trades(id) on delete cascade default null,
  status trade_status not null,
  sender_id uuid references users(id) on delete set null default null,
  sender_disputed boolean default false,
  sender_vaultless boolean default false,
  sender_total integer default 0 check (sender_total >= 0),
  receiver_id uuid references users(id) on delete set null default null,
  receiver_disputed boolean default false,
  receiver_vaultless boolean default false,
  receiver_total integer default 0 check (receiver_total >= 0),
  criteria jsonb default null,
  updated_at timestamptz default null,
  created_at timestamptz default now()
);

-- Add table comment
comment on table trades is 'Trade offers between users';

comment on column trades.id is 'Unique identifier of the trade';
comment on column trades.original_id is 'Original trade this counteroffer responds to';
comment on column trades.status is 'Current status of the trade';
comment on column trades.sender_id is 'User who sent the trade';
comment on column trades.sender_disputed is 'Whether the sender has disputed the trade';
comment on column trades.sender_vaultless is 'Whether the sender wants to exchange keys outside the platform';
comment on column trades.sender_total is 'Total selected apps offered by the sender';
comment on column trades.receiver_id is 'User who received the trade';
comment on column trades.receiver_disputed is 'Whether the receiver has disputed the trade';
comment on column trades.receiver_vaultless is 'Whether the receiver wants to exchange keys outside the platform';
comment on column trades.receiver_total is 'Total selected apps offered by the receiver';
comment on column trades.criteria is 'Criteria used to create the trade';
comment on column trades.updated_at is 'When the trade was last updated';
comment on column trades.created_at is 'When the trade was created';

-- Create trigger function to validate trade creation
create or replace function trades_validate_creation()
returns trigger
set search_path = ''
as $$
begin
  -- Check if original trade exists and is valid for counter-offer
  if new.original_id is not null then
    if not exists (
      select 1 from public.trades
      where id = new.original_id
      and status = 'pending'
      and receiver_id = new.sender_id
    ) then
      raise exception 'Invalid original trade for counter-offer';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function trades_validate_creation() is 'Validate counter-offer links when creating a trade';

-- Create trigger function to validate status changes
create or replace function trades_validate_status_change()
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

comment on function trades_validate_status_change() is 'Validate allowed trade status transitions and completion requirements';

-- Create trigger function to validate dispute changes
create or replace function trades_validate_dispute_change()
returns trigger
set search_path = ''
as $$
begin
  if (new.sender_disputed != old.sender_disputed or new.receiver_disputed != old.receiver_disputed)
    and old.status != 'completed' then
    raise exception 'Can only dispute completed trades';
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function trades_validate_dispute_change() is 'Allow disputes only on completed trades';

-- Create trigger function to prevent certain field changes
create or replace function trades_prevent_changes()
returns trigger
set search_path = ''
as $$
begin
  -- sender_id cannot change
  if new.sender_id != old.sender_id
  -- receiver_id cannot change
  or new.receiver_id != old.receiver_id
  -- original_id cannot change
  or new.original_id != old.original_id
  -- sender cannot change receiver_disputed or receiver_vaultless
  or ((select auth.uid()) = new.sender_id and (
    new.receiver_disputed != old.receiver_disputed or new.receiver_vaultless != old.receiver_vaultless
    ))
  -- receiver can only change status, receiver_disputed, or receiver_vaultless
  or ((select auth.uid()) = new.receiver_id and (
    new.sender_disputed != old.sender_disputed or
    new.sender_vaultless != old.sender_vaultless or
    new.sender_total != old.sender_total or
    new.receiver_total != old.receiver_total or
    new.criteria != old.criteria
  ))
    then
    raise exception 'Change not allowed';
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function trades_prevent_changes() is 'Prevent participants from changing protected trade fields';

-- Create function to send Discord notifications for trades
create or replace function send_discord_notification(p_trade public.trades, p_notification_type text)
returns void
set search_path = ''
as $$
declare
  target_user record;
  other_user record;
  discord_config record;
  message_text text;
  user_link text;
begin
  -- Only handle new_trade and accepted_trade
  if p_notification_type not in ('new_trade', 'accepted_trade') then
    return;
  end if;

  -- Get target user (who receives the Discord notification) and other user data
  if p_notification_type = 'new_trade' then
    select discord_id into target_user from public.users where id = p_trade.receiver_id;
    select display_name, steam_id, custom_url into other_user from public.users where id = p_trade.sender_id;
  else -- accepted_trade
    select discord_id into target_user from public.users where id = p_trade.sender_id;
    select display_name, steam_id, custom_url into other_user from public.users where id = p_trade.receiver_id;
  end if;

  -- If target user doesn't have Discord ID set, end function
  if target_user.discord_id is null then
    return;
  end if;

  -- Construct user link (prefer custom_url, fallback to steam_id)
  user_link := format('https://steamkey.trade/user/%s',
    coalesce(other_user.custom_url, other_user.steam_id));

  -- Construct message based on notification type
  if p_notification_type = 'new_trade' then
    message_text := format('<@%s> received a **new** [trade](https://steamkey.trade/trade/%s) from [%s](<%s>)',
      target_user.discord_id,
      p_trade.id,
      coalesce(other_user.display_name, 'Unknown User'),
      user_link
    );
  else -- accepted_trade
    message_text := format('[%s](<%s>) **accepted** the [trade](https://steamkey.trade/trade/%s) from <@%s>',
      coalesce(other_user.display_name, 'Unknown User'),
      user_link,
      p_trade.id,
      target_user.discord_id
    );
  end if;

  -- Retrieve Discord credentials from vault
  select
    (select decrypted_secret from vault.decrypted_secrets where name = 'discord_token' limit 1) as token,
    (select decrypted_secret from vault.decrypted_secrets where name = 'discord_channel' limit 1) as channel
  into discord_config;

  -- If Discord credentials are not available, end function
  if discord_config.token is null or discord_config.channel is null then
    return;
  end if;

  -- Send the HTTP POST request via pg_net
  perform net.http_post(
    url := format('https://discord.com/api/v10/channels/%s/messages', discord_config.channel),
    body := jsonb_build_object('content', message_text),
    headers := jsonb_build_object(
      'Authorization', format('Bot %s', discord_config.token),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  );

exception
  when others then
    -- Silently ignore errors to prevent breaking the main trade flow
    null;
end;
$$ language plpgsql security definer;

comment on function send_discord_notification(public.trades, text) is 'Post a Discord notification for a new or accepted trade when configured';

-- Create trigger function to handle notifications for trades
create or replace function trades_handle_notifications()
returns trigger
set search_path = ''
as $$
begin
  -- For new trades, create a notification for the receiver
  if tg_op = 'INSERT' and new.receiver_id is not null then
    -- Only send notification if the user has enabled 'new_trade' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.receiver_id
      and 'new_trade' = ANY(enabled_notifications)
    ) then
      insert into public.notifications (user_id, type, link)
      values (new.receiver_id, 'new_trade', '/trade/' || new.id);

      -- Send Discord notification
      perform public.send_discord_notification(new, 'new_trade');
    end if;
  end if;

  -- For updates, create a notification for the sender if trade is accepted
  if tg_op = 'UPDATE' and new.status = 'accepted' and new.sender_id is not null then
    -- Only send notification if the user has enabled 'accepted_trade' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.sender_id
      and 'accepted_trade' = ANY(enabled_notifications)
    ) then
      insert into public.notifications (user_id, type, link)
      values (new.sender_id, 'accepted_trade', '/trade/' || new.id);

      -- Send Discord notification
      perform public.send_discord_notification(new, 'accepted_trade');
    end if;
  end if;

  -- For updates, create a notification for the receiver if trade got disputed by the sender
  if tg_op = 'UPDATE' and new.sender_disputed and not old.sender_disputed then
    -- Only send notification if the user has enabled 'disputed_trade' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.receiver_id
      and 'disputed_trade' = ANY(enabled_notifications)
    ) then
      insert into public.notifications (user_id, type, link)
      values (new.receiver_id, 'disputed_trade', '/trade/' || new.id);
    end if;
  end if;

  -- For updates, create a notification for the sender if trade got disputed by the receiver
  if tg_op = 'UPDATE' and old.sender_disputed and not new.sender_disputed then
    -- Only send notification if the user has enabled 'resolved_trade' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.receiver_id
      and 'resolved_trade' = ANY(enabled_notifications)
    ) then
      insert into public.notifications (user_id, type, link)
      values (new.receiver_id, 'resolved_trade', '/trade/' || new.id);
    end if;
  end if;

  -- For updates, create a notification for the sender if trade got disputed by the receiver
  if tg_op = 'UPDATE' and new.receiver_disputed and not old.receiver_disputed then
    -- Only send notification if the user has enabled 'disputed_trade' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.sender_id
      and 'disputed_trade' = ANY(enabled_notifications)
    ) then
      insert into public.notifications (user_id, type, link)
      values (new.sender_id, 'disputed_trade', '/trade/' || new.id);
    end if;
  end if;

  -- For updates, create a notification for the sender if trade got resolved by the receiver
  if tg_op = 'UPDATE' and old.receiver_disputed and not new.receiver_disputed then
    -- Only send notification if the user has enabled 'resolved_trade' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.sender_id
      and 'resolved_trade' = ANY(enabled_notifications)
    ) then
      insert into public.notifications (user_id, type, link)
      values (new.sender_id, 'resolved_trade', '/trade/' || new.id);
    end if;
  end if;

  return new;
end;
$$ language plpgsql security definer;

comment on function trades_handle_notifications() is 'Create in-app notifications for trade lifecycle events';

-- Create trigger function to handle trade activity
create or replace function trades_handle_activity()
returns trigger
set search_path = ''
as $$
begin
  -- For new trades
  if tg_op = 'INSERT' then
    -- Record creation
    insert into public.trade_activity (trade_id, user_id, type)
    values (new.id, new.sender_id, 'created');

    -- Record counter if applicable
    if new.original_id is not null then
      insert into public.trade_activity (trade_id, user_id, type)
      values (new.original_id, new.sender_id, 'countered');

      -- abort original trade
      update public.trades set status = 'declined' where id = new.original_id;
    end if;

  -- For updates
  elsif tg_op = 'UPDATE' then
    -- Status changes
    if new.status != old.status then
      insert into public.trade_activity (trade_id, user_id, type)
      values (new.id, (select auth.uid()), new.status::text::public.trade_activity_type);

    -- Dispute changes
    elsif (new.sender_disputed != old.sender_disputed or new.receiver_disputed != old.receiver_disputed) then
      if new.sender_disputed or new.receiver_disputed then
        insert into public.trade_activity (trade_id, user_id, type)
        values (new.id, (select auth.uid()), 'disputed');
      else
        insert into public.trade_activity (trade_id, user_id, type)
        values (new.id, (select auth.uid()), 'resolved');
      end if;

    -- Other changes
    else
      insert into public.trade_activity (trade_id, user_id, type)
      values (new.id, (select auth.uid()), 'edited');
    end if;
  end if;

  return new;
end;
$$ language plpgsql security definer;

comment on function trades_handle_activity() is 'Record trade activity and decline countered original trades';

-- Create trigger function to sync both participants' master collections with a completed trade
create or replace function trades_sync_collections(p_trade_id uuid)
returns void
set search_path = ''
as $$
declare
  v_trade public.trades%rowtype;
  v_user_id uuid;
  v_partner_id uuid;
  v_update_collections boolean;
  v_vaultless boolean;
  v_master_tradelist_id text;
  v_app_id integer;
  v_app record;
  v_remaining integer;
  v_quantity_tag_id integer;
  v_to_remove numeric;
  v_had_delivery boolean;
  v_take numeric;
  v_new_quantity numeric;
  v_stock record;
begin
  select * into v_trade from public.trades where id = p_trade_id;

  if v_trade.id is null or v_trade.status != 'completed' then
    return;
  end if;

  v_vaultless := coalesce(v_trade.sender_vaultless, false);

  for v_user_id, v_partner_id in
    select v_trade.sender_id, v_trade.receiver_id
    union all
    select v_trade.receiver_id, v_trade.sender_id
  loop
    select automatic_trade_sync into v_update_collections
    from public.preferences
    where user_id = v_user_id;

    -- Vault-backed offers are removed from every tradelist once the last
    -- unspent copy is gone, independent of the collection sync preference.
    if not v_vaultless then
      for v_app_id in
        select distinct ta.app_id
        from public.trade_apps ta
        where ta.trade_id = p_trade_id
          and ta.user_id = v_user_id
          and ta.selected = true
      loop
        select count(*) into v_remaining
        from public.vault_entries ve
        where ve.user_id = v_user_id
          and ve.app_id = v_app_id
          and ve.trade_id is null;

        if v_remaining = 0 then
          delete from public.collection_apps ca
          where ca.app_id = v_app_id
            and (
              ca.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
              or ca.collection_id in (
                select ta.collection_id
                from public.trade_apps ta
                where ta.trade_id = p_trade_id
                  and ta.user_id = v_user_id
                  and ta.selected = true
                  and ta.app_id = v_app_id
                  and ta.collection_id is not null
              )
            );
        end if;
      end loop;
    end if;

    -- Skip optional collection updates for users that did not opt in
    if not coalesce(v_update_collections, false) then
      continue;
    end if;

    select id into v_master_tradelist_id
    from public.collections
    where user_id = v_user_id and master = true and type = 'tradelist';

    -- Received apps are owned now: add them to the library and stop wishing for them
    for v_app_id in
      select ta.app_id
      from public.trade_apps ta
      where ta.trade_id = p_trade_id
        and ta.user_id = v_partner_id
        and ta.selected = true
    loop
      insert into public.collection_apps (collection_id, app_id, source)
      select c.id, v_app_id, 'sync'
      from public.collections c
      where c.user_id = v_user_id and c.master = true and c.type = 'library'
      on conflict do nothing;

      delete from public.collection_apps ca
      using public.collections c
      where ca.collection_id = c.id
        and c.user_id = v_user_id
        and c.master = true
        and c.type = 'wishlist'
        and ca.app_id = v_app_id;
    end loop;

    if v_vaultless then
      select id into v_quantity_tag_id from public.tags where slug = 'quantity';

      for v_app in
        select
          ta.app_id,
          coalesce(ta.total, 1) as total,
          case
            when exists (
              select 1 from public.collections c
              where c.id = ta.collection_id and c.user_id = v_user_id
            ) then ta.collection_id
            else v_master_tradelist_id
          end as collection_id
        from public.trade_apps ta
        where ta.trade_id = p_trade_id
          and ta.user_id = v_user_id
          and ta.selected = true
      loop
        if v_app.collection_id is null then
          continue;
        end if;

        if v_quantity_tag_id is null or not exists (
          select 1 from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual'
            and st.tag_id = v_quantity_tag_id
        ) then
          delete from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual';

          delete from public.collection_apps ca
          where ca.app_id = v_app.app_id
            and (
              ca.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
              or ca.collection_id = v_app.collection_id
            );
          continue;
        end if;

        v_to_remove := greatest(coalesce(v_app.total, 1), 0);
        v_had_delivery := false;

        -- Consume traded copies across manual delivery counts first, then recompute quantity.
        for v_stock in
          select st.tag_id, coalesce(st.value_number, 0) as value_number
          from public.stock_tags st
          join public.tags t on t.id = st.tag_id
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual'
            and t.slug = any(array['steam_key', 'steam_gift', 'bundle_link', 'curator'])
            and coalesce(st.value_number, 0) > 0
          order by array_position(array['steam_key', 'steam_gift', 'bundle_link', 'curator'], t.slug)
        loop
          v_had_delivery := true;
          exit when v_to_remove <= 0;

          v_take := least(v_stock.value_number, v_to_remove);
          if v_stock.value_number - v_take <= 0 then
            delete from public.stock_tags st
            where st.user_id = v_user_id
              and st.app_id = v_app.app_id
              and st.tag_id = v_stock.tag_id;
          else
            update public.stock_tags st
            set value_number = st.value_number - v_take,
                updated_at = now()
            where st.user_id = v_user_id
              and st.app_id = v_app.app_id
              and st.tag_id = v_stock.tag_id;
          end if;

          v_to_remove := v_to_remove - v_take;
        end loop;

        if v_had_delivery then
          select coalesce(sum(greatest(coalesce(st.value_number, 0), 0)), 0)
          into v_new_quantity
          from public.stock_tags st
          join public.tags t on t.id = st.tag_id
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual'
            and t.slug = any(array['steam_key', 'steam_gift', 'bundle_link', 'curator']);
        else
          select coalesce(st.value_number, 0) - v_to_remove
          into v_new_quantity
          from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.tag_id = v_quantity_tag_id
            and st.source = 'manual';
        end if;

        if coalesce(v_new_quantity, 0) > 0 then
          update public.stock_tags st
          set value_number = v_new_quantity,
              updated_at = now()
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.tag_id = v_quantity_tag_id
            and st.source = 'manual';
        else
          delete from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual';

          delete from public.collection_apps ca
          where ca.app_id = v_app.app_id
            and (
              ca.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
              or ca.collection_id = v_app.collection_id
            );
        end if;
      end loop;
    end if;
  end loop;
end;
$$ language plpgsql security definer;

comment on function trades_sync_collections(uuid) is 'Sync participants'' collections and shared stock after a completed trade';

-- Only the trade completion trigger should run this, clients must not call it
revoke execute on function public.trades_sync_collections(uuid) from public;
revoke execute on function public.trades_sync_collections(uuid) from anon;
revoke execute on function public.trades_sync_collections(uuid) from authenticated;

-- Create trigger function to handle if a trade is completed
create or replace function trades_handle_completed()
returns trigger
set search_path = ''
as $$
declare
  v_new_vault_entry public.vault_entries%rowtype;
  v_vault_entry public.vault_entries%rowtype;
  v_user_id uuid;
  v_app_id integer;
  v_selected_apps integer[];
  v_group_ids uuid[];
  v_group_id uuid;
  v_group_owner_id uuid;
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

      -- The received entries of a key share a new group owned by the receiver
      v_new_group_id := gen_random_uuid();

      select user_id into v_group_owner_id
      from public.vault_entries
      where id = v_entry_ids[1];

      insert into public.vault_groups (id, user_id)
      values (
        v_new_group_id,
        case
          when v_group_owner_id = new.sender_id then new.receiver_id
          else new.sender_id
        end
      );

      -- Only public copy facts travel with the traded key
      insert into public.vault_tags (
        vault_group_id,
        tag_id,
        value_number,
        value_date,
        value_text,
        value_texts,
        private
      )
      select
        v_new_group_id,
        vt.tag_id,
        vt.value_number,
        vt.value_date,
        vt.value_text,
        vt.value_texts,
        false
      from public.vault_tags vt
      where vt.vault_group_id = v_group_id
        and not vt.private;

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
  end if;

  perform public.trades_sync_collections(new.id);

  return new;
end;
$$ language plpgsql security definer;

comment on function trades_handle_completed() is 'Exchange vault entries and update collections when a trade completes';

-- Create triggers
create trigger trades_validate_creation_trigger
before insert on trades
for each row
execute function trades_validate_creation();

create trigger trades_validate_status_change_trigger
before update of status on trades
for each row
execute function trades_validate_status_change();

create trigger trades_validate_dispute_change_trigger
before update of sender_disputed, receiver_disputed on trades
for each row
execute function trades_validate_dispute_change();

create trigger trades_prevent_changes_trigger
before update of sender_id, receiver_id on trades
for each row
execute function trades_prevent_changes();

create trigger trades_handle_activity_trigger
after insert or update on trades
for each row
execute function trades_handle_activity();

create trigger trades_handle_notifications_trigger
after insert or update on trades
for each row
execute function trades_handle_notifications();

create trigger trades_handle_completed_trigger
after update of status on trades
for each row
execute function trades_handle_completed();

-- Add date management triggers
create trigger trades_update_dates
before update on trades
for each row
execute function update_dates();

create trigger trades_insert_dates
before insert on trades
for each row
execute function insert_dates();

-- Enable RLS
alter table trades enable row level security;

-- Allow read access for all users
create policy trades_select on trades
for select
to authenticated, anon
using (true);

-- Allow creation with multiple conditions:
-- 1. User must be the sender
-- 2. Sender and receiver must be different
-- 3. Status must be pending
-- 4. Either receiver or criteria must be set, or both
create policy trades_insert on trades
for insert
to authenticated
with check (
  (select auth.uid()) = sender_id
  and sender_id != receiver_id
  and status = 'pending'
  and (receiver_id is not null or criteria is not null)
);

-- Allow update when user is sender or receiver
create policy trades_update on trades
for update
to authenticated
using (
  ((select auth.uid()) = sender_id or (select auth.uid()) = receiver_id)
)
with check (
  ((select auth.uid()) = sender_id or (select auth.uid()) = receiver_id)
);

-- Allow deletion with multiple conditions:
-- 1. User must be the sender
-- 2. Trade must be pending
create policy trades_delete on trades
for delete
to authenticated
using (
  (select auth.uid()) = sender_id
  and status = 'pending'
);
