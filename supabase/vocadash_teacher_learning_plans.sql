create or replace function public.vd_valid_learning_plan(p jsonb) returns boolean language sql immutable set search_path='' as $$
 select case when p is null then true when jsonb_typeof(p)<>'object' then false else
 coalesce(p->>'mode' in ('quick','smart','mastery') and p->'rounds' in ('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb) and p->'batch' in ('3'::jsonb,'5'::jsonb,'10'::jsonb,'20'::jsonb) and jsonb_typeof(p->'sound')='boolean' and jsonb_typeof(p->'freeReading')='boolean' and case when jsonb_typeof(p->'activities')='array' then jsonb_array_length(p->'activities') between 1 and 6 and exists(select 1 from jsonb_array_elements_text(p->'activities') x where x in ('meaning','cloze','translation','listening','spelling')) and not exists(select 1 from jsonb_array_elements_text(p->'activities') x where x not in ('meaning','cloze','translation','listening','spelling','reading')) and jsonb_array_length(p->'activities')=(select count(distinct x) from jsonb_array_elements_text(p->'activities') x) else false end,false) end
$$;
alter table public.vocadash_assignments add column learning_plan jsonb default null check (public.vd_valid_learning_plan(learning_plan));
alter table public.vocadash_progress add column activity_sessions jsonb not null default '{}'::jsonb check(jsonb_typeof(activity_sessions)='object' and octet_length(activity_sessions::text)<=200000);
grant execute on function public.vd_valid_learning_plan(jsonb) to authenticated;
grant update(activity_sessions) on public.vocadash_progress to authenticated;
grant insert(learning_plan) on public.vocadash_assignments to authenticated;
create or replace function public.vd_guard_plan_rounds() returns trigger language plpgsql set search_path='' as $$
declare n int;
begin
 select coalesce((a.learning_plan->>'rounds')::int,4) into n from public.vocadash_assignments a where a.id=new.assignment_id;
 if n is null or exists(select 1 from jsonb_each(new.marks) x where (x.value::text)::int>n*4-1) then raise exception 'Invalid assignment round'; end if;
 return new;
end $$;
create trigger vd_plan_round_limit before insert or update of marks on public.vocadash_progress for each row execute function public.vd_guard_plan_rounds();
create or replace function public.vocadash_save_progress_activities(p_assignment_id uuid,p_marks jsonb,p_session uuid,p_attempts integer,p_sum integer,p_activity jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; prior jsonb; merged jsonb; skill text; v jsonb; old jsonb; n int; c int; ms bigint; oldn int; oldc int; oldms bigint;
begin
 if p_session is null or p_activity is null or jsonb_typeof(p_activity)<>'object' or octet_length(p_activity::text)>4000 then raise exception 'Invalid activity'; end if;
 result:=public.vocadash_save_progress_accuracy(p_assignment_id,p_marks,p_session,p_attempts,p_sum);
 if p_activity='{}'::jsonb then return result; end if;
 select coalesce(p.activity_sessions->p_session::text,'{}'::jsonb) into prior from public.vocadash_progress p where p.assignment_id=p_assignment_id and p.student_id=auth.uid() for update;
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
end $$;
revoke all on function public.vocadash_save_progress_activities(uuid,jsonb,uuid,integer,integer,jsonb) from public,anon;
grant execute on function public.vocadash_save_progress_activities(uuid,jsonb,uuid,integer,integer,jsonb) to authenticated;
