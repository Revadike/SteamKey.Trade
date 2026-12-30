create or replace function public.process_unread_message_notifications()
returns void
set search_path = ''
as $$
begin
  -- Clear notifications for trades viewed since the notification was created
  update public.notifications n
  set read = true
  where n.type = 'unread_messages'::public.notification
    and not n.read
    and exists (
      select 1
      from public.trade_views tv
      where tv.user_id = n.user_id
        and n.link = '/trade/' || tv.trade_id
        and coalesce(tv.updated_at, tv.created_at) >= n.created_at
    );

  -- Insert notifications for unread messages from the last minute
  -- This query:
  -- 1. Finds messages from the last minute
  -- 2. Determines the recipient (the other user in the trade)
  -- 3. Checks if they've viewed the trade since the latest message
  -- 4. Checks if notifications are enabled for that user
  -- 5. Groups by trade_id and recipient to send only one notification per trade
  -- 6. Skips trades that already have an unread notification
  insert into public.notifications (user_id, type, link)
  select 
    distinct recipient_id, 
    'unread_messages'::public.notification, 
    '/trade/' || trade_id
  from (
    -- Get messages from the last minute and identify recipients
    select
      tm.trade_id,
      case 
        when tm.user_id = t.sender_id then t.receiver_id
        else t.sender_id
      end as recipient_id,
      max(tm.created_at) as latest_message_time
    from public.trade_messages tm
    join public.trades t on t.id = tm.trade_id
    where tm.created_at > now() - interval '1 minute'
    group by tm.trade_id, recipient_id
  ) as recent_messages
  where 
    -- Only send if notifications are enabled for this user
    exists (
      select 1 
      from public.preferences
      where user_id = recipient_id
      and 'unread_messages' = any(enabled_notifications)
    )
    -- Only send if user hasn't viewed the trade since the latest message
    and (
      not exists (
        select 1
        from public.trade_views tv
        where tv.trade_id = recent_messages.trade_id 
        and tv.user_id = recent_messages.recipient_id
      ) 
      or exists (
        select 1
        from public.trade_views tv
        where tv.trade_id = recent_messages.trade_id 
        and tv.user_id = recent_messages.recipient_id
        and coalesce(tv.updated_at, tv.created_at) < recent_messages.latest_message_time
      )
    )
    -- Only send if there is no unread notification for this trade
    and not exists (
      select 1
      from public.notifications n
      where n.user_id = recent_messages.recipient_id
        and n.type = 'unread_messages'::public.notification
        and n.link = '/trade/' || recent_messages.trade_id
        and not n.read
    );
end;
$$ language plpgsql security definer;

comment on function public.process_unread_message_notifications() is 'Create one unread message notification per trade not yet viewed by the recipient';