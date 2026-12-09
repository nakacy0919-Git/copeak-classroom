-- Preserve the write-once passage; only the owner's compact styling metadata is editable.
alter table public.assignment_student_texts add column if not exists focus_ranges jsonb;
alter table public.assignment_student_texts add constraint student_focus_ranges_bounded
check (focus_ranges is null or
  (jsonb_typeof(focus_ranges) = 'array' and octet_length(focus_ranges::text) <= 8192
   and case when jsonb_typeof(focus_ranges) = 'array' then jsonb_array_length(focus_ranges) <= 60 else false end));
revoke update on public.assignment_student_texts from authenticated;
grant update (focus_ranges) on public.assignment_student_texts to authenticated;
create policy "student updates own personal text styling" on public.assignment_student_texts
for update to authenticated
using (student_id = (select auth.uid()))
with check (student_id = (select auth.uid()));
