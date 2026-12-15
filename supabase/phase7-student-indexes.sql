-- Phase 7 candidate indexes, validated in an isolated 100,000-student fixture.
-- Run each CREATE INDEX CONCURRENTLY separately outside a transaction after approval.
-- Not applied to production by the benchmark; no policy or schema data is changed.
create index concurrently if not exists class_members_student_class_idx
  on public.class_members(student_id,class_id);
create index concurrently if not exists manual_scores_student_assignment_idx
  on public.manual_scores(student_id,assignment_id);
create index concurrently if not exists assignment_preserved_passes_student_assignment_idx
  on public.assignment_preserved_passes(student_id,assignment_id);
