-- Add a distinct assignment format without altering legacy lesson_type.
alter table public.assignments add column if not exists student_input_enabled boolean not null default false;
alter table public.assignments add column if not exists student_input_instructions text;
create table if not exists public.assignment_student_texts (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  lesson_text text not null check (char_length(btrim(lesson_text)) between 1 and 4000),
  created_at timestamptz not null default now(),
  primary key (assignment_id,student_id)
);
alter table public.assignment_student_texts enable row level security;
revoke all on public.assignment_student_texts from anon, authenticated;
grant select,insert on public.assignment_student_texts to authenticated;
create policy "student or authorized teacher reads personal text" on public.assignment_student_texts for select to authenticated
using (student_id = (select auth.uid()) or public.can_read_assignment_student(assignment_id,student_id));
create policy "student registers eligible personal text once" on public.assignment_student_texts for insert to authenticated
with check (student_id = (select auth.uid()) and exists (
  select 1 from public.assignments a where a.id=assignment_id and a.student_input_enabled
  and a.is_published and now() >= a.release_at and now() < a.due_at
  and public.is_student_member_of_assignment_class(a.id,(select auth.uid()))
  and (a.audience_type='class' or exists (select 1 from public.assignment_targets t where t.assignment_id=a.id and t.student_id=(select auth.uid())))
));
-- A personal assignment may only receive a result after its student's text is fixed.
create policy "personal text required before submission" on public.submissions as restrictive for insert to authenticated
with check (not exists (select 1 from public.assignments a where a.id=assignment_id and a.student_input_enabled)
or exists (select 1 from public.assignment_student_texts t where t.assignment_id=submissions.assignment_id and t.student_id=(select auth.uid())));
