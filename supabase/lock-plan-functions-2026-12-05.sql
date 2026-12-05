-- Lock plan and usage functions to the server, 5 December 2026
--
-- Supabase's security check found these SECURITY DEFINER functions callable from the
-- browser (anon / signed-in students) with any user id:
--   increment_usage(user, feature)  → a student could use up another student's limits
--   effective_plan(user), plan_limit(user, key) → anyone could look up another student's plan
--   enforce_saved_items_limit(), enforce_tracked_exams_limit() → trigger functions, never
--     meant to be called directly
-- The site only calls them from the server (service role) or through triggers, which run
-- them as their owner, so taking EXECUTE away from public/anon/authenticated changes nothing
-- for students. Save and track limits keep working through the triggers.

revoke execute on function public.increment_usage(uuid, text) from public, anon, authenticated;
revoke execute on function public.effective_plan(uuid) from public, anon, authenticated;
revoke execute on function public.plan_limit(uuid, text) from public, anon, authenticated;
revoke execute on function public.enforce_saved_items_limit() from public, anon, authenticated;
revoke execute on function public.enforce_tracked_exams_limit() from public, anon, authenticated;

grant execute on function public.increment_usage(uuid, text) to service_role;
grant execute on function public.effective_plan(uuid) to service_role;
grant execute on function public.plan_limit(uuid, text) to service_role;
grant execute on function public.enforce_saved_items_limit() to service_role;
grant execute on function public.enforce_tracked_exams_limit() to service_role;

-- RESTORE:
--   grant execute on function public.effective_plan(uuid) to anon, authenticated;
--   grant execute on function public.plan_limit(uuid, text) to anon, authenticated;
--   grant execute on function public.increment_usage(uuid, text) to authenticated;
--   grant execute on function public.enforce_saved_items_limit() to anon, authenticated;
--   grant execute on function public.enforce_tracked_exams_limit() to anon, authenticated;
