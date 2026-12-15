-- Review and validate in a staging Supabase project before applying to production.
-- Additive read-only RPC; existing tables, RLS and writes unchanged.
create or replace function public.get_my_classroom_snapshot_v1()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $snapshot$
with
  memberships as (
    select c.id, c.name, c.school_id, c.learning_notice_mode
    from public.class_members m
    join public.classes c on c.id = m.class_id
    where m.student_id = (select auth.uid())
    limit 2
  ),
  chosen as (
    select * from memberships where (select count(*) from memberships) = 1
  ),
  lessons as (
    select to_jsonb(a) || jsonb_build_object(
      'class_display_order', ac.display_order,
      'class_assignment_no', ac.class_assignment_no
    ) as row, a.week_no, a.id
    from chosen c
    join public.assignment_classes ac on ac.class_id = c.id
    join public.assignments a on a.id = ac.assignment_id
    where a.is_published = true
    order by a.week_no, a.id limit 1001
  ),
  attempts as (
    select s.* from public.submissions s
    where s.student_id = (select auth.uid()) and exists (select 1 from chosen)
    order by s.submitted_at, s.id limit 1001
  ),
  scores as (
    select s.assignment_id,s.student_id,s.score,s.wpm,s.comprehension,s.score_version,s.updated_at
    from public.manual_scores s
    where s.student_id = (select auth.uid()) and exists (select 1 from chosen)
    limit 1001
  ),
  passes as (
    select p.assignment_id,p.student_id from public.assignment_preserved_passes p
    where p.student_id = (select auth.uid()) and exists (select 1 from chosen)
    limit 1001
  )
select case
  when (select auth.uid()) is null then jsonb_build_object('status','fallback')
  when (select count(*) from memberships) <> 1 then jsonb_build_object('status','fallback')
  when (select count(*) from lessons)>1000 or (select count(*) from attempts)>1000
    or (select count(*) from scores)>1000 or (select count(*) from passes)>1000
    then jsonb_build_object('status','fallback')
  else jsonb_build_object(
    'status','ok',
    'class',(select to_jsonb(c) from chosen c),
    'assignments',coalesce((select jsonb_agg(l.row order by l.week_no,l.id) from lessons l),'[]'::jsonb),
    'submissions',coalesce((select jsonb_agg(to_jsonb(s) order by s.submitted_at,s.id) from attempts s),'[]'::jsonb),
    'manualScores',coalesce((select jsonb_agg(to_jsonb(s)) from scores s),'[]'::jsonb),
    'preservedPasses',coalesce((select jsonb_agg(to_jsonb(p)) from passes p),'[]'::jsonb)
  )
end;
$snapshot$;
revoke all on function public.get_my_classroom_snapshot_v1() from public, anon;
grant execute on function public.get_my_classroom_snapshot_v1() to authenticated;
