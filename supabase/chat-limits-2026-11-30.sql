-- AI chat limits per plan, 30 November 2026
--
--   Free     10 messages a day
--   Premium  50 messages a day
--   Pro      unlimited
--
-- A day runs from midnight to midnight India time. Messages are counted in user_usage
-- (feature_type 'ai_chat_day'), one row per student per day. Only the server (service role)
-- can count or refund, so students can't change their own count.

-- Limits live with the plan, so the Pricing page and the chat read the same numbers
update public.subscription_plans
  set features = features || jsonb_build_object('ai_chat_messages', 10, 'ai_chat_period', 'day') where id = 'free';
update public.subscription_plans
  set features = features || jsonb_build_object('ai_chat_messages', 50, 'ai_chat_period', 'day') where id = 'premium';
update public.subscription_plans
  set features = features || jsonb_build_object('ai_chat_messages', 'unlimited', 'ai_chat_period', 'day') where id = 'pro';

-- Start of "today" in India, as a timestamp
create or replace function public.chat_day_start() returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
$$;

-- Counts one message if the student is under p_limit (null = no limit).
-- Returns the new count for today, or -1 when the limit was already reached (nothing counted).
-- One statement, so two messages sent at the same moment can't both slip past the limit.
create or replace function public.use_chat_message(p_user_id uuid, p_limit integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
  v_day timestamptz := public.chat_day_start();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server can count chat messages' using errcode = '42501';
  end if;
  if p_limit is not null and p_limit <= 0 then
    return -1;
  end if;
  insert into public.user_usage (user_id, feature_type, usage_count, period_start, period_end)
  values (p_user_id, 'ai_chat_day', 1, v_day, v_day + interval '1 day')
  on conflict (user_id, feature_type, period_start)
  do update set usage_count = public.user_usage.usage_count + 1, updated_at = now()
    where p_limit is null or public.user_usage.usage_count < p_limit
  returning usage_count into v_count;
  return coalesce(v_count, -1);
end;
$$;

-- Gives a message back when the assistant failed to answer it
create or replace function public.refund_chat_message(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server can refund chat messages' using errcode = '42501';
  end if;
  update public.user_usage
    set usage_count = greatest(usage_count - 1, 0), updated_at = now()
    where user_id = p_user_id and feature_type = 'ai_chat_day' and period_start = public.chat_day_start();
end;
$$;

revoke all on function public.use_chat_message(uuid, integer) from public, anon, authenticated;
revoke all on function public.refund_chat_message(uuid) from public, anon, authenticated;
grant execute on function public.use_chat_message(uuid, integer) to service_role;
grant execute on function public.refund_chat_message(uuid) to service_role;

-- RESTORE
-- drop function if exists public.use_chat_message(uuid, integer);
-- drop function if exists public.refund_chat_message(uuid);
-- drop function if exists public.chat_day_start();
-- update public.subscription_plans set features = (features - 'ai_chat_period') || '{"ai_chat_messages": 5}' where id = 'free';
-- update public.subscription_plans set features = (features - 'ai_chat_period') || '{"ai_chat_messages": "unlimited"}' where id in ('premium', 'pro');
