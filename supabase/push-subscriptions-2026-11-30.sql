-- Phone notifications for exam reminders (Web Push), 30 November 2026
--
-- One row per phone or browser where a student turned on notifications. The browser gives
-- an endpoint plus two keys; the daily reminder job (scripts/exam-alerts.ts) sends to every
-- row of a student. Rows go when the student turns notifications off, when the browser
-- says the subscription has expired, or with the account (ON DELETE CASCADE).

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

-- Students see and remove their own phones; adding goes through the server (/api/push),
-- which checks the sign-in and moves an endpoint to whoever is signed in on that phone now.
drop policy if exists "Students read own push subscriptions" on public.push_subscriptions;
create policy "Students read own push subscriptions" on public.push_subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "Students delete own push subscriptions" on public.push_subscriptions;
create policy "Students delete own push subscriptions" on public.push_subscriptions
  for delete using (auth.uid() = user_id);

revoke all on public.push_subscriptions from anon;
grant select, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- exam_alert_log records how the email went; this records the phone side
alter table public.exam_alert_log add column if not exists push_status text;

-- RESTORE:
--   alter table public.exam_alert_log drop column if exists push_status;
--   drop table if exists public.push_subscriptions;
