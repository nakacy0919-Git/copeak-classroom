create or replace function public.vocadash_check_challenge() returns trigger language plpgsql security invoker set search_path='' as $$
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
  gap:=case prior_round when 1 then interval '8 hours' when 2 then interval '16 hours' else interval '24 hours' end;
  if prior_at is null or clock_timestamp()<prior_at+gap then permitted:=prior_round; end if;
 end if;
 if exists(select 1 from jsonb_each(new.marks) m where (m.value::text)::int>permitted*4-1) then raise exception 'Next challenge is not available yet'; end if;
 select coalesce(min((coalesce((new.marks->>i)::int,0)+1)/4),0) into next_round from unnest(ids) i;
 new.completed_rounds:=next_round;
 new.round_completed_at:=case when next_round>prior_round then clock_timestamp() else prior_at end;
 new.updated_at:=clock_timestamp();
 return new;
end $$;

-- The PIN hash is provisioned separately, never committed to source control.
create schema if not exists vocadash_private;
revoke all on schema vocadash_private from public,anon,authenticated;
create table vocadash_private.pin_config(singleton boolean primary key default true check(singleton),pin_hash text not null);
create table vocadash_private.teacher_gate(
 user_id uuid primary key references auth.users(id) on delete cascade,
 session_id text,
 unlocked_until timestamptz,
 attempts int not null default 0,
 window_start timestamptz not null default now()
);
alter table vocadash_private.pin_config enable row level security;
alter table vocadash_private.teacher_gate enable row level security;
revoke all on all tables in schema vocadash_private from public,anon,authenticated;
create function public.vocadash_unlock_teacher(p_pin text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid text:=auth.jwt()->>'session_id'; gate vocadash_private.teacher_gate%rowtype; hash text; verified boolean;
begin
 if uid is null or sid is null or not public.is_approved_teacher(uid) then return false; end if;
 insert into vocadash_private.teacher_gate(user_id) values(uid) on conflict(user_id) do nothing;
 select * into gate from vocadash_private.teacher_gate where user_id=uid for update;
 if gate.window_start<clock_timestamp()-interval '15 minutes' then gate.attempts:=0;gate.window_start:=clock_timestamp();end if;
 if gate.attempts>=5 then return false;end if;
 select pin_hash into hash from vocadash_private.pin_config where singleton;
 verified:=coalesce(p_pin ~ '^[0-9]{4}$' and hash=extensions.crypt(p_pin,hash),false);
 if verified then
 update vocadash_private.teacher_gate set session_id=sid,unlocked_until=clock_timestamp()+interval '30 minutes',attempts=0,window_start=clock_timestamp() where user_id=uid;
 else
 update vocadash_private.teacher_gate set attempts=gate.attempts+1,window_start=gate.window_start where user_id=uid;
 end if;
 return verified;
end $$;
revoke all on function public.vocadash_unlock_teacher(text) from public,anon;
grant execute on function public.vocadash_unlock_teacher(text) to authenticated;
create function public.vocadash_teacher_unlocked() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.is_approved_teacher(auth.uid()) and exists(
 select 1 from vocadash_private.teacher_gate g where g.user_id=auth.uid() and g.session_id=auth.jwt()->>'session_id' and g.unlocked_until>now()
 )
$$;
revoke all on function public.vocadash_teacher_unlocked() from public,anon;
grant execute on function public.vocadash_teacher_unlocked() to authenticated;
alter policy vd_assignment_create on public.vocadash_assignments with check(
 public.is_teacher_of_class(class_id) and (select public.vocadash_teacher_unlocked()) and due_at>=release_at+interval '48 hours'
);
