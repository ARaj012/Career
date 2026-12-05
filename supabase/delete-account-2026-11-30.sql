-- "Delete my account", 30 November 2026
--
-- Removes everything a student has on Snova, as the Privacy Policy promises: profile, saved
-- items, tracked exams and settings, notifications, career-match history, reviews, roadmap
-- progress and usage counts. Tables linked to auth.users with ON DELETE CASCADE (user_profiles,
-- user_accounts, user_subscriptions, user_usage, payment_history, user_alert_settings,
-- exam_alert_log) go when the login itself is deleted; the tables below are not linked that
-- way, so they are cleared here first, in one transaction. Server (service role) only.

create or replace function public.delete_user_data(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_table text;
  v_n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server can delete account data' using errcode = '42501';
  end if;
  foreach v_table in array array[
    'college_reviews', 'user_exam_tracking_preferences', 'user_notifications', 'user_qualifications',
    'user_recommendation_history', 'user_roadmap_node_progress', 'user_roadmap_progress',
    'user_saved_careers', 'user_saved_colleges', 'user_saved_exams', 'user_saved_roadmaps',
    'user_scholarship_applications', 'user_subjects'
  ] loop
    execute format('delete from public.%I where user_id = $1', v_table) using p_user_id;
    get diagnostics v_n = row_count;
    v_counts := v_counts || jsonb_build_object(v_table, v_n);
  end loop;
  return v_counts;
end;
$$;

revoke all on function public.delete_user_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_data(uuid) to service_role;

-- RESTORE: drop function if exists public.delete_user_data(uuid);
