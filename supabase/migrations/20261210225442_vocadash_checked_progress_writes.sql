-- Route student progress writes through checked RPCs; no direct client updates.
create schema if not exists vocadash_write_private;
revoke all on schema vocadash_write_private from public, anon, authenticated;
grant usage on schema vocadash_write_private to authenticated;
CREATE OR REPLACE FUNCTION vocadash_write_private.vocadash_save_progress(p_assignment_id uuid, p_marks jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or p_marks is null or jsonb_typeof(p_marks)<>'object' or octet_length(p_marks::text)>100000 then raise exception 'Invalid progress'; end if;
 -- Explicit authorization before privileged write.
 if not exists(select 1 from public.vocadash_assignments a join public.class_members cm on cm.class_id=a.class_id and cm.student_id=auth.uid() join public.profiles pr on pr.id=auth.uid() and pr.role='student' where a.id=p_assignment_id and a.release_at<=statement_timestamp() and a.due_at>=statement_timestamp() and (a.target_student_ids is null or auth.uid()=any(a.target_student_ids))) then raise exception 'Assignment not available for saving'; end if;
 if exists(select 1 from jsonb_each(p_marks) m where m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb) or not exists(select 1 from public.vocadash_assignments a where a.id=p_assignment_id and m.key=any(a.word_ids))) then raise exception 'Invalid marks'; end if;
 insert into public.vocadash_progress(assignment_id,student_id,marks)
 values(p_assignment_id,auth.uid(),'{}'::jsonb) on conflict(assignment_id,student_id) do nothing;
 update public.vocadash_progress as p set marks=(
 select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) from (
 select key k,max(value::text::int) v from (select * from jsonb_each(p.marks) union all select * from jsonb_each(p_marks)) x group by key) merged
 ) where p.assignment_id=p_assignment_id and p.student_id=auth.uid()
 returning jsonb_build_object('marks',p.marks,'review_at',p.review_at,'round_completed_at',p.round_completed_at,'completed_rounds',p.completed_rounds) into result;
 if result is null then raise exception 'Progress not available'; end if;
 return result;
end $function$;
revoke all on function vocadash_write_private.vocadash_save_progress(uuid,jsonb) from public, anon, authenticated;
grant execute on function vocadash_write_private.vocadash_save_progress(uuid,jsonb) to authenticated;
create or replace function public.vocadash_save_progress(p_assignment_id uuid,p_marks jsonb) returns jsonb language sql security invoker set search_path='' as $wrapper$ select vocadash_write_private.vocadash_save_progress(p_assignment_id,p_marks); $wrapper$;
revoke all on function public.vocadash_save_progress(uuid,jsonb) from public, anon;
grant execute on function public.vocadash_save_progress(uuid,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION vocadash_write_private.vocadash_save_progress_accuracy(p_assignment_id uuid, p_marks jsonb, p_session uuid, p_attempts integer, p_sum integer)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; previous jsonb; k text:=p_session::text;
begin
 if p_session is null or p_attempts is null or p_sum is null or p_attempts<0 or p_attempts>100000 or p_sum<0 or p_sum>p_attempts*100 then raise exception 'Invalid accuracy'; end if;
 result:=vocadash_write_private.vocadash_save_progress(p_assignment_id,p_marks);
 if p_attempts>0 then
 select p.reading_sessions->k into previous from public.vocadash_progress p where p.assignment_id=p_assignment_id and p.student_id=auth.uid() for update;
 if previous is null and exists(select 1 from public.vocadash_progress p where p.assignment_id=p_assignment_id and p.student_id=auth.uid() and octet_length(p.reading_sessions::text)>262144) then raise exception 'Reading session limit exceeded'; end if;
 if previous is null or (previous->>'count')::int<p_attempts then
  if previous is not null and (p_sum<(previous->>'sum')::int or p_sum-(previous->>'sum')::int>(p_attempts-(previous->>'count')::int)*100) then raise exception 'Invalid cumulative accuracy'; end if;
  update public.vocadash_progress p set reading_sessions=jsonb_set(p.reading_sessions,array[k],jsonb_build_object('count',p_attempts,'sum',p_sum),true) where p.assignment_id=p_assignment_id and p.student_id=auth.uid();
 end if;
 end if;
 return result;
end $function$;
revoke all on function vocadash_write_private.vocadash_save_progress_accuracy(uuid,jsonb,uuid,integer,integer) from public, anon, authenticated;
grant execute on function vocadash_write_private.vocadash_save_progress_accuracy(uuid,jsonb,uuid,integer,integer) to authenticated;
create or replace function public.vocadash_save_progress_accuracy(p_assignment_id uuid,p_marks jsonb,p_session uuid,p_attempts integer,p_sum integer) returns jsonb language sql security invoker set search_path='' as $wrapper$ select vocadash_write_private.vocadash_save_progress_accuracy(p_assignment_id,p_marks,p_session,p_attempts,p_sum); $wrapper$;
revoke all on function public.vocadash_save_progress_accuracy(uuid,jsonb,uuid,integer,integer) from public, anon;
grant execute on function public.vocadash_save_progress_accuracy(uuid,jsonb,uuid,integer,integer) to authenticated;
CREATE OR REPLACE FUNCTION vocadash_write_private.vocadash_save_progress_activities(p_assignment_id uuid, p_marks jsonb, p_session uuid, p_attempts integer, p_sum integer, p_activity jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; prior jsonb; merged jsonb; skill text; v jsonb; old jsonb; n int; c int; ms bigint; oldn int; oldc int; oldms bigint;
begin
 if p_session is null or p_activity is null or jsonb_typeof(p_activity)<>'object' or octet_length(p_activity::text)>4000 then raise exception 'Invalid activity'; end if;
 result:=vocadash_write_private.vocadash_save_progress_accuracy(p_assignment_id,p_marks,p_session,p_attempts,p_sum);
 if p_activity='{}'::jsonb then return result; end if;
 select coalesce(p.activity_sessions->p_session::text,'{}'::jsonb) into prior from public.vocadash_progress p where p.assignment_id=p_assignment_id and p.student_id=auth.uid() for update;
 if prior='{}'::jsonb and exists(select 1 from public.vocadash_progress p where p.assignment_id=p_assignment_id and p.student_id=auth.uid() and octet_length(p.activity_sessions::text)>262144) then raise exception 'Activity session limit exceeded'; end if;
 merged:=prior;
 for skill,v in select key,value from jsonb_each(p_activity) loop
  if skill not in ('meaning','cloze','translation','listening','spelling') or jsonb_typeof(v)<>'object' or jsonb_typeof(v->'count') is distinct from 'number' or jsonb_typeof(v->'correct') is distinct from 'number' or jsonb_typeof(v->'ms') is distinct from 'number' then raise exception 'Invalid activity'; end if;
  n:=(v->>'count')::int;c:=(v->>'correct')::int;ms:=(v->>'ms')::bigint;
  if n<1 or n>100000 or c<0 or c>n or ms<0 or ms>n::bigint*300000 then raise exception 'Invalid activity totals'; end if;
  old:=prior->skill;oldn:=coalesce((old->>'count')::int,0);oldc:=coalesce((old->>'correct')::int,0);oldms:=coalesce((old->>'ms')::bigint,0);
  if n>oldn then
   if c<oldc or c-oldc>n-oldn or ms<oldms or ms-oldms>(n-oldn)::bigint*300000 then raise exception 'Invalid activity increments'; end if;
   merged:=jsonb_set(merged,array[skill],jsonb_build_object('count',n,'correct',c,'ms',ms),true);
  end if;
 end loop;
 if merged is distinct from prior then update public.vocadash_progress p set activity_sessions=jsonb_set(p.activity_sessions,array[p_session::text],merged,true) where p.assignment_id=p_assignment_id and p.student_id=auth.uid();end if;
 return result;
end $function$;
revoke all on function vocadash_write_private.vocadash_save_progress_activities(uuid,jsonb,uuid,integer,integer,jsonb) from public, anon, authenticated;
grant execute on function vocadash_write_private.vocadash_save_progress_activities(uuid,jsonb,uuid,integer,integer,jsonb) to authenticated;
create or replace function public.vocadash_save_progress_activities(p_assignment_id uuid,p_marks jsonb,p_session uuid,p_attempts integer,p_sum integer,p_activity jsonb) returns jsonb language sql security invoker set search_path='' as $wrapper$ select vocadash_write_private.vocadash_save_progress_activities(p_assignment_id,p_marks,p_session,p_attempts,p_sum,p_activity); $wrapper$;
revoke all on function public.vocadash_save_progress_activities(uuid,jsonb,uuid,integer,integer,jsonb) from public, anon;
grant execute on function public.vocadash_save_progress_activities(uuid,jsonb,uuid,integer,integer,jsonb) to authenticated;
revoke insert, update on public.vocadash_progress from authenticated, anon, public;
revoke insert(assignment_id,student_id,marks), update(marks,reading_sessions,activity_sessions,updated_at) on public.vocadash_progress from authenticated, anon, public;
