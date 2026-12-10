-- VocaDash practice assignments; independent of existing reading and writing assignments.
create table public.vocadash_assignments (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.classes(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 240),
 course_id text not null check(char_length(course_id) between 1 and 160),
 unit_id text not null check(char_length(unit_id) between 1 and 160),
 version text not null check(version ~ '^[0-9a-f]{64}$'),
 word_ids text[] not null check(cardinality(word_ids) between 1 and 500 and array_position(word_ids,null) is null),
 word_count int generated always as (cardinality(word_ids)) stored,
 release_at timestamptz not null default now(),
 due_at timestamptz not null check(due_at>release_at),
 created_at timestamptz not null default now()
);
create index vocadash_assignments_class_idx on public.vocadash_assignments(class_id,release_at);
create table public.vocadash_progress (
 assignment_id uuid not null references public.vocadash_assignments(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
 marks jsonb not null default '{}'::jsonb check(jsonb_typeof(marks)='object' and octet_length(marks::text)<=100000),
 meaning_count int generated always as (jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ == 1 || @ == 3)'))) stored,
 complete_count int generated always as (jsonb_array_length(jsonb_path_query_array(marks,'$.* ? (@ == 3)'))) stored,
 updated_at timestamptz not null default now(),
 primary key(assignment_id,student_id)
);
create index vocadash_progress_student_idx on public.vocadash_progress(student_id,assignment_id);
alter table public.vocadash_assignments enable row level security;
alter table public.vocadash_progress enable row level security;
revoke all on public.vocadash_assignments,public.vocadash_progress from public,anon,authenticated;
grant select,insert on public.vocadash_assignments to authenticated;
grant select on public.vocadash_progress to authenticated;
grant insert(assignment_id,student_id,marks),update(marks,updated_at) on public.vocadash_progress to authenticated;
create policy vd_assignment_read on public.vocadash_assignments for select to authenticated using(
 public.is_teacher_of_class(class_id) or (release_at<=now() and public.is_student_in_class(class_id))
);
create policy vd_assignment_create on public.vocadash_assignments for insert to authenticated with check(public.is_teacher_of_class(class_id));
create policy vd_progress_read on public.vocadash_progress for select to authenticated using(
 exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and (public.is_teacher_of_class(a.class_id) or (student_id=(select auth.uid()) and public.is_student_in_class(a.class_id))))
);
create policy vd_progress_insert on public.vocadash_progress for insert to authenticated with check(
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and not exists(select 1 from jsonb_each(marks) m where not(m.key=any(a.word_ids)) or m.value not in ('1'::jsonb,'3'::jsonb)))
);
create policy vd_progress_update on public.vocadash_progress for update to authenticated using(
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id))
) with check(
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and not exists(select 1 from jsonb_each(marks) m where not(m.key=any(a.word_ids)) or m.value not in ('1'::jsonb,'3'::jsonb)))
);
-- Merge monotonically across browser tabs and devices. RLS still applies.
create function public.vocadash_save_progress(p_assignment_id uuid,p_marks jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or p_marks is null or jsonb_typeof(p_marks)<>'object' or octet_length(p_marks::text)>100000 then raise exception 'Invalid progress'; end if;
 insert into public.vocadash_progress as p(assignment_id,student_id,marks)
 values(p_assignment_id,auth.uid(),p_marks)
 on conflict(assignment_id,student_id) do update set
 marks=(select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) from (
 select key k,max(value::text::int) v from (
 select * from jsonb_each(p.marks) union all select * from jsonb_each(excluded.marks)
 ) x group by key) merged),updated_at=now()
 returning marks into result;
 return result;
end $$;
revoke all on function public.vocadash_save_progress(uuid,jsonb) from public,anon;
grant execute on function public.vocadash_save_progress(uuid,jsonb) to authenticated;
