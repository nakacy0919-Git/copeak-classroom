-- Phase 3: Copeak reading dashboard row-delta; preserves all source RLS policies.
create or replace function public.reading_student_delta_v1(
  p_class_id uuid, p_known jsonb default '{}'::jsonb
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.class_members cm
    where cm.student_id=(select auth.uid()) and cm.class_id=p_class_id
  ) then
    raise exception 'Class membership required' using errcode='42501';
  end if;
  if p_known is null or jsonb_typeof(p_known)<>'object' then
    raise exception 'Invalid delta manifest' using errcode='22023';
  end if;
  if octet_length(p_known::text)>400000 then
    raise exception 'Delta manifest too large' using errcode='22023';
  end if;
  if (select count(*) from jsonb_object_keys(p_known))>4000 then
    raise exception 'Delta manifest too large' using errcode='22023';
  end if;
  with visible as (
    select 'a:'||a.id::text as key,
      to_jsonb(a)||jsonb_build_object('class_display_order',ac.display_order,
        'class_assignment_no',ac.class_assignment_no) as row
    from public.assignment_classes ac join public.assignments a on a.id=ac.assignment_id
    where ac.class_id=p_class_id and a.is_published
    union all
    select 'r:'||s.id::text, to_jsonb(s)
    from public.submissions s where s.student_id=(select auth.uid())
    union all
    select 'm:'||m.assignment_id::text,to_jsonb(m)
    from (select assignment_id,student_id,score,wpm,comprehension,score_version,updated_at
      from public.manual_scores where student_id=(select auth.uid())) m
    union all
    select 'p:'||p.assignment_id::text,to_jsonb(p)
    from (select assignment_id,student_id from public.assignment_preserved_passes
      where student_id=(select auth.uid())) p
  ), hashed as (
    select key,row,md5(row::text) as hash from visible
  )
  select jsonb_build_object(
    'changed', coalesce((select jsonb_agg(jsonb_build_object('key',h.key,'hash',h.hash,'row',h.row))
      from hashed h where p_known->>h.key is distinct from h.hash),'[]'::jsonb),
    'removed', coalesce((select jsonb_agg(k.key) from jsonb_object_keys(p_known) k(key)
      where not exists(select 1 from hashed h where h.key=k.key)),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.reading_student_delta_v1(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.reading_student_delta_v1(uuid,jsonb) to authenticated;
