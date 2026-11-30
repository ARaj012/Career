-- Plan features and limits, 30 November 2026
--
-- One place for every plan rule: subscription_plans.features. The Pricing page shows it,
-- and the database, API routes and reminder emails enforce it.
--
--                          Free            Premium              Pro
--   AI chat                10 a day        50 a day             unlimited
--   AI career advice       3 a month       20 a month           unlimited
--   Saved careers+colleges 10              unlimited            unlimited
--   Tracked exams          2               10                   unlimited
--   Reminder types         exam day        reg. closes + exam   all four
--   Reminder timing        1 day before    7 and 1 day before   60/30/15/7/3/1 days and on the day
--   Reminder emails        no (in-app)     yes                  yes
--   Choose reminders/exam  no              no                   yes
--   Study roadmap          no              yes                  yes
--   Daily study planner    no              no                   yes
--   Past career matches    no              yes                  yes
--   Priority support       no              no                   yes
--
-- Browsing (careers, colleges, exams, scholarships, cutoffs, placements, fees vs placements,
-- compare tools, scholarship matcher, previous papers, blog) is free for everyone.
-- Limits only stop NEW saves/tracking; nothing a student already saved is removed.

update public.subscription_plans set features = '{
  "ai_chat_messages": 10, "ai_chat_period": "day",
  "ai_advice": 3, "ai_advice_period": "month",
  "saved_items": 10, "tracked_exams": 2,
  "reminder_events": ["exam_date"], "reminder_days": [1], "reminder_email": false, "reminder_choice": false,
  "study_roadmap": false, "daily_planner": false, "recommendation_history": false, "priority_support": false
}'::jsonb where id = 'free';

update public.subscription_plans set features = '{
  "ai_chat_messages": 50, "ai_chat_period": "day",
  "ai_advice": 20, "ai_advice_period": "month",
  "saved_items": "unlimited", "tracked_exams": 10,
  "reminder_events": ["registration_end", "exam_date"], "reminder_days": [7, 1], "reminder_email": true, "reminder_choice": false,
  "study_roadmap": true, "daily_planner": false, "recommendation_history": true, "priority_support": false
}'::jsonb, description = 'More AI help, unlimited saves and email reminders for key exam dates' where id = 'premium';

update public.subscription_plans set features = '{
  "ai_chat_messages": "unlimited", "ai_chat_period": "day",
  "ai_advice": "unlimited", "ai_advice_period": "month",
  "saved_items": "unlimited", "tracked_exams": "unlimited",
  "reminder_events": ["registration_start", "registration_end", "exam_date", "result"], "reminder_days": [60, 30, 15, 7, 3, 1, 0], "reminder_email": true, "reminder_choice": true,
  "study_roadmap": true, "daily_planner": true, "recommendation_history": true, "priority_support": true
}'::jsonb, description = 'Unlimited AI, complete exam alerts, a daily study planner and priority support' where id = 'pro';

update public.subscription_plans set description = 'Explore careers, colleges, exams and scholarships for free' where id = 'free';

-- The plan a student is on right now: their active plan, or Free if a paid plan has run out
create or replace function public.effective_plan(p_user_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when s.plan_id <> 'free' and s.current_period_end is not null and s.current_period_end < now()
                then 'free' else s.plan_id end
    from public.user_subscriptions s
    where s.user_id = p_user_id and s.status = 'active'
    limit 1
  ), 'free')
$$;

-- A numeric limit from the student's plan; null means unlimited
create or replace function public.plan_limit(p_user_id uuid, p_key text) returns integer
language sql stable security definer set search_path = public as $$
  select case jsonb_typeof(p.features -> p_key)
           when 'number' then (p.features ->> p_key)::integer
           else null end
  from public.subscription_plans p
  where p.id = public.effective_plan(p_user_id)
$$;

-- Start of the current day or month in India
create or replace function public.usage_period_start(p_period text) returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc(case when p_period = 'month' then 'month' else 'day' end, now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
$$;

-- Counts one use of a feature if under p_limit (null = no limit). Returns the new count, or -1 at the limit.
create or replace function public.use_feature(p_user_id uuid, p_feature text, p_limit integer, p_period text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
  v_start timestamptz := public.usage_period_start(p_period);
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server can count feature use' using errcode = '42501';
  end if;
  if p_limit is not null and p_limit <= 0 then return -1; end if;
  insert into public.user_usage (user_id, feature_type, usage_count, period_start, period_end)
  values (p_user_id, p_feature || '_' || p_period, 1, v_start,
          v_start + case when p_period = 'month' then interval '1 month' else interval '1 day' end)
  on conflict (user_id, feature_type, period_start)
  do update set usage_count = public.user_usage.usage_count + 1, updated_at = now()
    where p_limit is null or public.user_usage.usage_count < p_limit
  returning usage_count into v_count;
  return coalesce(v_count, -1);
end;
$$;

create or replace function public.refund_feature(p_user_id uuid, p_feature text, p_period text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server can refund feature use' using errcode = '42501';
  end if;
  update public.user_usage set usage_count = greatest(usage_count - 1, 0), updated_at = now()
  where user_id = p_user_id and feature_type = p_feature || '_' || p_period
    and period_start = public.usage_period_start(p_period);
end;
$$;

revoke all on function public.use_feature(uuid, text, integer, text) from public, anon, authenticated;
revoke all on function public.refund_feature(uuid, text, text) from public, anon, authenticated;
grant execute on function public.use_feature(uuid, text, integer, text) to service_role;
grant execute on function public.refund_feature(uuid, text, text) to service_role;

-- Saved careers + colleges share one allowance; re-saving something already saved is fine.
-- (The row is read as jsonb so the same function works for both tables.)
create or replace function public.enforce_saved_items_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := public.plan_limit(new.user_id, 'saved_items');
  v_count integer;
  v_new jsonb := to_jsonb(new);
begin
  if v_limit is null then return new; end if;
  if tg_table_name = 'user_saved_careers' then
    if exists (select 1 from public.user_saved_careers where user_id = new.user_id and career_id = (v_new ->> 'career_id')::uuid) then return new; end if;
  else
    if exists (select 1 from public.user_saved_colleges where user_id = new.user_id and college_id = (v_new ->> 'college_id')::uuid) then return new; end if;
  end if;
  select (select count(*) from public.user_saved_careers where user_id = new.user_id)
       + (select count(*) from public.user_saved_colleges where user_id = new.user_id) into v_count;
  if v_count >= v_limit then
    raise exception 'plan_limit:saved_items:%', v_limit using errcode = 'P0001',
      hint = 'Your plan allows ' || v_limit || ' saved careers and colleges.';
  end if;
  return new;
end;
$$;

create or replace function public.enforce_tracked_exams_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := public.plan_limit(new.user_id, 'tracked_exams');
  v_count integer;
begin
  if v_limit is null then return new; end if;
  if exists (select 1 from public.user_saved_exams where user_id = new.user_id and exam_id = new.exam_id) then return new; end if;
  select count(*) into v_count from public.user_saved_exams where user_id = new.user_id;
  if v_count >= v_limit then
    raise exception 'plan_limit:tracked_exams:%', v_limit using errcode = 'P0001',
      hint = 'Your plan allows ' || v_limit || ' tracked exams.';
  end if;
  return new;
end;
$$;

drop trigger if exists saved_careers_limit on public.user_saved_careers;
create trigger saved_careers_limit before insert on public.user_saved_careers
  for each row execute function public.enforce_saved_items_limit();
drop trigger if exists saved_colleges_limit on public.user_saved_colleges;
create trigger saved_colleges_limit before insert on public.user_saved_colleges
  for each row execute function public.enforce_saved_items_limit();
drop trigger if exists tracked_exams_limit on public.user_saved_exams;
create trigger tracked_exams_limit before insert on public.user_saved_exams
  for each row execute function public.enforce_tracked_exams_limit();

-- RESTORE: drop the triggers and functions above, and set features back from git history
-- (supabase/chat-limits-2026-11-30.sql holds the chat keys; earlier keys are in the 2026-11 snapshot).
