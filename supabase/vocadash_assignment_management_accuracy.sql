alter table public.vocadash_progress add column if not exists reading_sessions jsonb not null default '{}'::jsonb check(jsonb_typeof(reading_sessions)='object' and octet_length(reading_sessions::text)<=200000);
grant update(reading_sessions) on public.vocadash_progress to authenticated;
create or replace function public.vocadash_save_progress_accuracy(p_assignment_id uuid,p_marks jsonb,p_session uuid,p_attempts integer,p_sum integer) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb; previous jsonb; k text:=p_session::text;
begin
 if p_session is null or p_attempts is null or p_sum is null or p_attempts<0 or p_attempts>100000 or p_sum<0 or p_sum>p_attempts*100 then raise exception 'Invalid accuracy'; end if;
 result:=public.vocadash_save_progress(p_assignment_id,p_marks);
 if p_attempts>0 then
 select p.reading_sessions->k into previous from public.vocadash_progress p where p.assignment_id=p_assignment_id and p.student_id=auth.uid() for update;
 if previous is null or (previous->>'count')::int<p_attempts then
  if previous is not null and (p_sum<(previous->>'sum')::int or p_sum-(previous->>'sum')::int>(p_attempts-(previous->>'count')::int)*100) then raise exception 'Invalid cumulative accuracy'; end if;
  update public.vocadash_progress p set reading_sessions=jsonb_set(p.reading_sessions,array[k],jsonb_build_object('count',p_attempts,'sum',p_sum),true) where p.assignment_id=p_assignment_id and p.student_id=auth.uid();
 end if;
 end if;
 return result;
end $$;
revoke all on function public.vocadash_save_progress_accuracy(uuid,jsonb,uuid,integer,integer) from public,anon;
grant execute on function public.vocadash_save_progress_accuracy(uuid,jsonb,uuid,integer,integer) to authenticated;
grant update(title,due_at,reading_pass_percent,quiz_mode,course_id,unit_id,unit_ids,version,word_ids,word_count,target_student_ids) on public.vocadash_assignments to authenticated;
grant delete on public.vocadash_assignments to authenticated;
create policy vd_assignment_edit on public.vocadash_assignments for update to authenticated using (public.is_teacher_of_class(class_id) and (select public.vocadash_teacher_unlocked())) with check (public.is_teacher_of_class(class_id) and (select public.vocadash_teacher_unlocked()) and due_at>release_at and (target_student_ids is null or (cardinality(target_student_ids)=(select count(distinct u.id) from unnest(target_student_ids) u(id)) and not exists(select 1 from unnest(target_student_ids) u(id) where not exists(select 1 from public.class_members cm where cm.class_id=vocadash_assignments.class_id and cm.student_id=u.id)))));
create policy vd_assignment_delete on public.vocadash_assignments for delete to authenticated using (public.is_teacher_of_class(class_id) and (select public.vocadash_teacher_unlocked()));
create or replace function public.vocadash_guard_assignment_edit() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.course_id,new.unit_id,new.unit_ids,new.version,new.word_ids,new.word_count,new.target_student_ids,new.reading_pass_percent,new.quiz_mode) is distinct from (old.course_id,old.unit_id,old.unit_ids,old.version,old.word_ids,old.word_count,old.target_student_ids,old.reading_pass_percent,old.quiz_mode) and exists(select 1 from public.vocadash_progress p where p.assignment_id=old.id) then raise exception '学習開始済みの課題は課題名と締切のみ変更できます'; end if;
 return new;
end $$;
create trigger vd_assignment_edit_guard before update on public.vocadash_assignments for each row execute function public.vocadash_guard_assignment_edit();
