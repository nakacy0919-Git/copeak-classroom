-- Existing assignments are class-wide (NULL). Only current members can be selected.
alter table public.vocadash_assignments add column if not exists target_student_ids uuid[];
alter table public.vocadash_assignments add constraint vocadash_targets_valid check (
 target_student_ids is null or (cardinality(target_student_ids) between 1 and 1000 and array_ndims(target_student_ids)=1 and array_position(target_student_ids,null) is null)
);
alter policy vd_assignment_read on public.vocadash_assignments using (
 public.is_teacher_of_class(class_id) or (release_at<=now() and public.is_student_in_class(class_id) and (target_student_ids is null or (select auth.uid())=any(target_student_ids)))
);
alter policy vd_assignment_create on public.vocadash_assignments with check (
 public.is_teacher_of_class(class_id) and (select public.vocadash_teacher_unlocked()) and due_at>release_at
 and (target_student_ids is null or (
 cardinality(target_student_ids)=(select count(distinct id) from unnest(target_student_ids) as u(id))
 and not exists(select 1 from unnest(target_student_ids) as u(id) where not exists(select 1 from public.class_members cm where cm.class_id=vocadash_assignments.class_id and cm.student_id=u.id))
 ))
);
-- Progress policies already use an RLS-filtered assignment lookup. Explicit target checks provide defense in depth.
alter policy vd_progress_read on public.vocadash_progress using (
 exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and (public.is_teacher_of_class(a.class_id) or (student_id=(select auth.uid()) and public.is_student_in_class(a.class_id) and (a.target_student_ids is null or (select auth.uid())=any(a.target_student_ids)))))
);
alter policy vd_progress_insert on public.vocadash_progress with check (
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and (a.target_student_ids is null or (select auth.uid())=any(a.target_student_ids)) and not exists(select 1 from jsonb_each(marks) m where not(m.key=any(a.word_ids)) or m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb)))
);
alter policy vd_progress_update on public.vocadash_progress using (
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and (a.target_student_ids is null or (select auth.uid())=any(a.target_student_ids)))
) with check (
 student_id=(select auth.uid()) and exists(select 1 from public.vocadash_assignments a where a.id=assignment_id and a.release_at<=now() and public.is_student_in_class(a.class_id) and (a.target_student_ids is null or (select auth.uid())=any(a.target_student_ids)) and not exists(select 1 from jsonb_each(marks) m where not(m.key=any(a.word_ids)) or m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb)))
);
