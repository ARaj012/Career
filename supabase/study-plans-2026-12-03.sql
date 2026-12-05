-- Daily study planner progress, 3 December 2026
--
-- One row per student and exam: which syllabus steps they ticked and on which day, their
-- own extra tasks, and which subjects they are preparing (null = all). The plan itself is
-- built from exam_syllabus on the fly (apps/web/src/lib/study-plan.ts), so only progress is
-- stored. Goes with the account (ON DELETE CASCADE). Written through /api/study-plan, which
-- checks the student's plan includes the daily planner.

create table if not exists public.user_study_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  subjects text[],
  done jsonb not null default '{}'::jsonb,
  custom jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, exam_id)
);

alter table public.user_study_plans enable row level security;

drop policy if exists "Students read own study plans" on public.user_study_plans;
create policy "Students read own study plans" on public.user_study_plans
  for select using (auth.uid() = user_id);

revoke all on public.user_study_plans from anon;
grant select on public.user_study_plans to authenticated;
grant all on public.user_study_plans to service_role;

-- RESTORE: drop table if exists public.user_study_plans;
