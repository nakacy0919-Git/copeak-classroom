-- Read-only gradebook bundle; does not alter grading, records, or RLS.
create or replace function public.teacher_gradebook_rows_v1(p_class_id uuid, p_assignment_ids uuid[], p_student_ids uuid[])
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $gradebook$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_teacher_of_class(p_class_id),false) then
    raise exception 'Approved class teacher required' using errcode='42501';
  end if;
  if coalesce(cardinality(p_assignment_ids),0)>1000 or coalesce(cardinality(p_student_ids),0)>1000 then
    return jsonb_build_object('status','fallback');
  end if;
  with eligible_assignments as (
    select a.id from public.assignments a
    where a.id=any(p_assignment_ids) and (a.class_id=p_class_id or exists (
      select 1 from public.assignment_classes ac where ac.assignment_id=a.id and ac.class_id=p_class_id))
  ), eligible_students as (
    select m.student_id from public.class_members m
    where m.class_id=p_class_id and m.student_id=any(p_student_ids)
  ), attempts as (
    select s.id,s.assignment_id,s.student_id,s.accuracy,s.wpm,s.comprehension,s.score_version,s.submitted_at
    from public.submissions s join eligible_assignments a on a.id=s.assignment_id
    join eligible_students m on m.student_id=s.student_id
    order by s.submitted_at,s.id limit 4001
  ), manual as (
    select s.assignment_id,s.student_id,s.score,s.wpm,s.comprehension,s.score_version,s.updated_at
    from public.manual_scores s join eligible_assignments a on a.id=s.assignment_id
    join eligible_students m on m.student_id=s.student_id
    limit 2001
  ), passes as (
    select s.assignment_id,s.student_id
    from public.assignment_preserved_passes s join eligible_assignments a on a.id=s.assignment_id
    join eligible_students m on m.student_id=s.student_id
    limit 2001
  )
  select case when (select count(*) from attempts)>4000 or (select count(*) from manual)>2000 or (select count(*) from passes)>2000
    then jsonb_build_object('status','fallback')
    else jsonb_build_object('status','ok','classId',p_class_id,
      'submissions',coalesce((select jsonb_agg(to_jsonb(s) order by s.submitted_at,s.id) from attempts s),'[]'::jsonb),
      'manualScores',coalesce((select jsonb_agg(to_jsonb(s)) from manual s),'[]'::jsonb),
      'preservedPasses',coalesce((select jsonb_agg(to_jsonb(s)) from passes s),'[]'::jsonb))
  end into result;
  if octet_length(result::text)>2000000 then return jsonb_build_object('status','fallback'); end if;
  return result;
end;
$gradebook$;
revoke all on function public.teacher_gradebook_rows_v1(uuid,uuid[],uuid[]) from public,anon;
grant execute on function public.teacher_gradebook_rows_v1(uuid,uuid[],uuid[]) to authenticated;
