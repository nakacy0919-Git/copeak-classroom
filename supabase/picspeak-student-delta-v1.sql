-- Phase 3: read-only, RLS-preserving student dashboard delta.
-- Apply through Supabase migration tooling. No existing policy or table is changed.
create or replace function public.picspeak_student_delta_v1(
  p_known jsonb default '{}'::jsonb,
  p_pilot boolean default false
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_known is null or jsonb_typeof(p_known) <> 'object' then
    raise exception 'Invalid delta manifest' using errcode = '22023';
  end if;
  if octet_length(p_known::text) > 400000 then
    raise exception 'Delta manifest too large' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_object_keys(p_known)) > 4000 then
    raise exception 'Delta manifest too large' using errcode = '22023';
  end if;
  with visible as (
    select 'a:' || a.id::text as key, to_jsonb(a) as row
    from (
      select id,title,mode,theme_id,level,time_limit,due_at,pass_percent,pass_seconds,
             pass_correct,pass_reading_percent,pass_picture_percent,pass_qa_rating
      from public.picspeak_assignments
      where is_published and (coalesce(p_pilot,false) or mode='snapshot')
    ) a
    union all
    select 'r:' || r.id::text, to_jsonb(r)
    from (
      select id,assignment_id,score_raw,score_percent,completion_percent,word_count,
             wpm,duration_seconds,metrics,recorded_at
      from public.picspeak_attempts
      where student_id = (select auth.uid())
    ) r
  ), hashed as (
    select key, row, md5(row::text) as hash from visible
  )
  select jsonb_build_object(
    'changed', coalesce((select jsonb_agg(jsonb_build_object('key',h.key,'hash',h.hash,'row',h.row))
      from hashed h where p_known ->> h.key is distinct from h.hash), '[]'::jsonb),
    'removed', coalesce((select jsonb_agg(k.key) from jsonb_object_keys(p_known) k(key)
      where not exists (select 1 from hashed h where h.key=k.key)), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.picspeak_student_delta_v1(jsonb,boolean) from public, anon, authenticated;
grant execute on function public.picspeak_student_delta_v1(jsonb,boolean) to authenticated;
