-- Admit card and answer key dates, 30 November 2026
--
-- Two more dates per exam sitting, filled by the exam automation only from quotes on the
-- official site (same rules as the other dates). Reminders for them are part of Pro: a
-- reminder when admit cards are out (download) and when the answer key is expected.

alter table public.exam_schedules add column if not exists admit_card_date date;
alter table public.exam_schedules add column if not exists answer_key_date date;

comment on column public.exam_schedules.admit_card_date is 'First day admit cards / hall tickets can be downloaded (official source only)';
comment on column public.exam_schedules.answer_key_date is 'Day the provisional answer key is released (official source only)';

-- Pro reminders include the two new dates
update public.subscription_plans
set features = jsonb_set(features, '{reminder_events}',
  '["registration_start","registration_end","admit_card","exam_date","answer_key","result"]'::jsonb)
where id = 'pro';

-- The reminder log accepts the two new events
alter table public.exam_alert_log drop constraint if exists exam_alert_log_event_check;
alter table public.exam_alert_log add constraint exam_alert_log_event_check
  check (event = any (array['registration_start','registration_end','admit_card','exam_date','answer_key','result']));

-- RESTORE:
--   update public.subscription_plans set features = jsonb_set(features, '{reminder_events}',
--     '["registration_start","registration_end","exam_date","result"]'::jsonb) where id = 'pro';
--   alter table public.exam_schedules drop column if exists answer_key_date;
--   alter table public.exam_schedules drop column if exists admit_card_date;
