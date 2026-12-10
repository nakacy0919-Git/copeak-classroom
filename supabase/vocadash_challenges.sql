-- Four spaced rounds, with no additional per-attempt rows.
alter table public.vocadash_progress add column completed_rounds integer not null default 0 check(completed_rounds between 0 and 4);
alter table public.vocadash_progress add column round_completed_at timestamptz;
alter table public.vocadash_progress add column challenge_meaning_count integer generated always as (
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 1)'))+
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 5)'))+
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 9)'))+
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 13)'))
) stored;
alter table public.vocadash_progress add column challenge_complete_count integer generated always as (
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 3)'))+
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 7)'))+
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 11)'))+
 jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ >= 15)'))
) stored;
alter policy vd_progress_insert on public.vocadash_progress with check(
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and not exists(select 1 from jsonb_each(marks) m where not(m.key=any(a.word_ids)) or m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb)))
);
alter policy vd_progress_update on public.vocadash_progress with check(
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and not exists(select 1 from jsonb_each(marks) m where not(m.key=any(a.word_ids)) or m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb)))
);
create function public.vocadash_check_challenge() returns trigger language plpgsql security invoker set search_path='' as $$
declare ids text[]; prior_round int:=0; prior_at timestamptz; permitted int; next_round int; gap interval;
begin
 select a.word_ids into ids from public.vocadash_assignments a where a.id=new.assignment_id;
 if ids is null then raise exception 'Assignment is not available'; end if;
 if jsonb_typeof(new.marks)<>'object' or exists(select 1 from jsonb_each(new.marks) m where not(m.key=any(ids)) or m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb)) then raise exception 'Invalid marks'; end if;
 if tg_op='UPDATE' then
  prior_round:=old.completed_rounds; prior_at:=old.round_completed_at;
  if exists(select 1 from jsonb_each(old.marks) m where coalesce((new.marks->>m.key)::int,0)<(m.value::text)::int) then raise exception 'Progress cannot move backward'; end if;
 end if;
 permitted:=least(4,prior_round+1);
 if prior_round between 1 and 3 then
  gap:=case prior_round when 1 then interval '24 hours' when 2 then interval '72 hours' else interval '168 hours' end;
  if prior_at is null or clock_timestamp()<prior_at+gap then permitted:=prior_round; end if;
 end if;
 if exists(select 1 from jsonb_each(new.marks) m where (m.value::text)::int>permitted*4-1) then raise exception 'Next challenge is not available yet'; end if;
 select coalesce(min((coalesce((new.marks->>i)::int,0)+1)/4),0) into next_round from unnest(ids) i;
 new.completed_rounds:=next_round;
 new.round_completed_at:=case when next_round>prior_round then clock_timestamp() else prior_at end;
 new.updated_at:=clock_timestamp();
 return new;
end $$;
revoke all on function public.vocadash_check_challenge() from public,anon,authenticated;
create trigger vocadash_challenge_guard before insert or update on public.vocadash_progress for each row execute function public.vocadash_check_challenge();
create or replace function public.vocadash_save_progress(p_assignment_id uuid,p_marks jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or p_marks is null or jsonb_typeof(p_marks)<>'object' or octet_length(p_marks::text)>100000 then raise exception 'Invalid progress'; end if;
 insert into public.vocadash_progress(assignment_id,student_id,marks)
 values(p_assignment_id,auth.uid(),'{}'::jsonb) on conflict(assignment_id,student_id) do nothing;
 update public.vocadash_progress as p set marks=(
 select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) from (
 select key k,max(value::text::int) v from (select * from jsonb_each(p.marks) union all select * from jsonb_each(p_marks)) x group by key) merged
 ) where p.assignment_id=p_assignment_id and p.student_id=auth.uid()
 returning jsonb_build_object('marks',p.marks,'round_completed_at',p.round_completed_at,'completed_rounds',p.completed_rounds) into result;
 if result is null then raise exception 'Progress not available'; end if;
 return result;
end $$;
revoke all on function public.vocadash_save_progress(uuid,jsonb) from public,anon;
grant execute on function public.vocadash_save_progress(uuid,jsonb) to authenticated;
