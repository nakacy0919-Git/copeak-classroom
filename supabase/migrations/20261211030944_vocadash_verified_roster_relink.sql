-- A roster seat, not a display name, is the authority for account recovery.
-- The existing PIN-verified join RPC is SECURITY DEFINER owned by postgres.
CREATE OR REPLACE FUNCTION private.vd_verified_roster_relink(p_class uuid, p_old uuid, p_new uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $fn$
  SELECT current_user = 'postgres'
    AND p_old IS NOT NULL AND p_new IS NOT NULL AND p_old <> p_new
    AND auth.uid() = p_new
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=p_new AND p.role='student')
    AND EXISTS (SELECT 1 FROM public.class_roster r WHERE r.class_id=p_class AND r.linked_student_id=p_old)
    AND EXISTS (SELECT 1 FROM public.class_members m WHERE m.class_id=p_class AND m.student_id=p_new)
    AND NOT EXISTS (SELECT 1 FROM public.class_members m WHERE m.class_id=p_class AND m.student_id=p_old)
    AND NOT EXISTS (SELECT 1 FROM public.class_roster r WHERE r.class_id=p_class AND r.linked_student_id=p_new);
$fn$;
REVOKE ALL ON FUNCTION private.vd_verified_roster_relink(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.vocadash_guard_assignment_edit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- Only an exact recipient substitution from the trusted nested roster trigger
  -- may pass the post-learning content lock. No general administrative bypass.
  IF current_user='postgres' AND pg_trigger_depth()>1 THEN
    IF (to_jsonb(NEW)-'target_student_ids') = (to_jsonb(OLD)-'target_student_ids')
       AND OLD.target_student_ids IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.class_roster r
         WHERE r.class_id=OLD.class_id AND r.linked_student_id=ANY(OLD.target_student_ids)
           AND private.vd_verified_roster_relink(OLD.class_id,r.linked_student_id,auth.uid())
           AND NEW.target_student_ids = CASE WHEN auth.uid()=ANY(OLD.target_student_ids)
             THEN array_remove(OLD.target_student_ids,r.linked_student_id)
             ELSE array_replace(OLD.target_student_ids,r.linked_student_id,auth.uid()) END
       ) THEN
      RETURN NEW;
    END IF;
  END IF;

 if (new.course_id,new.unit_id,new.unit_ids,new.version,new.word_ids,new.word_count,new.target_student_ids,new.reading_pass_percent,new.quiz_mode) is distinct from (old.course_id,old.unit_id,old.unit_ids,old.version,old.word_ids,old.word_count,old.target_student_ids,old.reading_pass_percent,old.quiz_mode) and exists(select 1 from public.vocadash_progress p where p.assignment_id=old.id) then raise exception '学習開始済みの課題は課題名と締切のみ変更できます'; end if;
 return new;
end $function$;
CREATE OR REPLACE FUNCTION public.vocadash_check_challenge()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare ids text[]; prior_round int:=0; prior_at timestamptz; next_round int; item text; mark int; previous int; review jsonb:='{}'::jsonb;
begin
  -- Preserve every progress field, including review and round timestamps.
  -- This exception can only be reached inside the PIN-verified roster relink.
  IF TG_OP='UPDATE' AND current_user='postgres' AND pg_trigger_depth()>1 THEN
    IF NEW.student_id IS DISTINCT FROM OLD.student_id
       AND (to_jsonb(NEW)-'student_id')=(to_jsonb(OLD)-'student_id')
       AND EXISTS (
         SELECT 1 FROM public.vocadash_assignments a
         WHERE a.id=OLD.assignment_id
           AND private.vd_verified_roster_relink(a.class_id,OLD.student_id,NEW.student_id)
       ) THEN
      RETURN NEW;
    END IF;
  END IF;
  -- Serialize saves for this student/class with an account relink, without
  -- serializing unrelated students. Recheck membership after waiting.
  IF auth.uid()=NEW.student_id THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('vd-seat:'||a.class_id::text||':'||NEW.student_id::text,0))
      FROM public.vocadash_assignments a WHERE a.id=NEW.assignment_id;
    IF NOT EXISTS (
      SELECT 1 FROM public.vocadash_assignments a
      JOIN public.class_members m ON m.class_id=a.class_id AND m.student_id=NEW.student_id
      WHERE a.id=NEW.assignment_id AND (a.target_student_ids IS NULL OR NEW.student_id=ANY(a.target_student_ids))
    ) THEN
      RAISE EXCEPTION 'VocaDash account changed; reopen Classroom';
    END IF;
  END IF;

 select a.word_ids into ids from public.vocadash_assignments a where a.id=new.assignment_id;
 if ids is null then raise exception 'Assignment is not available'; end if;
 if jsonb_typeof(new.marks)<>'object' or exists(select 1 from jsonb_each(new.marks) m where not(m.key=any(ids)) or m.value not in ('1'::jsonb,'3'::jsonb,'5'::jsonb,'7'::jsonb,'9'::jsonb,'11'::jsonb,'13'::jsonb,'15'::jsonb)) then raise exception 'Invalid marks'; end if;
 if tg_op='UPDATE' then
  prior_round:=old.completed_rounds;prior_at:=old.round_completed_at;review:=old.review_at;
  if exists(select 1 from jsonb_each(old.marks) m where coalesce((new.marks->>m.key)::int,0)<(m.value::text)::int) then raise exception 'Progress cannot move backward'; end if;
 end if;
 for item,mark in select key,(value::text)::int from jsonb_each(new.marks) loop
  previous:=0;
  if tg_op='UPDATE' then previous:=coalesce((old.marks->>item)::int,0); end if;
  if (mark+1)/4>(previous+1)/4 then review:=jsonb_set(review,array[item],to_jsonb(floor(extract(epoch from clock_timestamp())*1000)::bigint),true);end if;
 end loop;
 select coalesce(min((coalesce((new.marks->>i)::int,0)+1)/4),0) into next_round from unnest(ids) i;
 new.review_at:=review;
 new.completed_rounds:=next_round;
 new.round_completed_at:=case when next_round>prior_round then clock_timestamp() else prior_at end;
 new.updated_at:=clock_timestamp();
 return new;
end $function$;
-- Check targeted publications against concurrent roster recovery.
CREATE OR REPLACE FUNCTION private.vd_lock_targeted_publication()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE v_id uuid;
BEGIN
  IF TG_OP='UPDATE' AND NEW.target_student_ids IS NOT DISTINCT FROM OLD.target_student_ids THEN RETURN NEW; END IF;
  IF current_user='postgres' AND pg_trigger_depth()>1 THEN RETURN NEW; END IF;
  IF NEW.target_student_ids IS NULL THEN RETURN NEW; END IF;
  FOR v_id IN SELECT DISTINCT u.sid FROM unnest(NEW.target_student_ids) u(sid) ORDER BY u.sid LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('vd-seat:'||NEW.class_id::text||':'||v_id::text,0));
    IF NOT public.is_student_in_class_for_user(NEW.class_id,v_id) THEN
      RAISE EXCEPTION 'VocaDash recipient changed; refresh the class roster and retry';
    END IF;
  END LOOP;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION private.vd_lock_targeted_publication() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS vd_lock_targeted_publication ON public.vocadash_assignments;
CREATE TRIGGER vd_lock_targeted_publication BEFORE INSERT OR UPDATE OF target_student_ids
ON public.vocadash_assignments FOR EACH ROW EXECUTE FUNCTION private.vd_lock_targeted_publication();

CREATE OR REPLACE FUNCTION private.vd_follow_roster_account_relink()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE v_id uuid;
BEGIN
  IF OLD.linked_student_id IS NULL OR NEW.linked_student_id IS NULL
     OR OLD.linked_student_id=NEW.linked_student_id THEN RETURN NEW; END IF;
  IF OLD.class_id<>NEW.class_id OR OLD.id<>NEW.id OR OLD.student_number<>NEW.student_number THEN
    RAISE EXCEPTION 'Cannot move VocaDash learning data between roster seats';
  END IF;
  -- On a verified join, the old membership is already removed and the new
  -- membership already inserted by join_class_with_roster. The roster row
  -- remains locked and still carries the old account in this BEFORE trigger.
  IF NOT coalesce(private.vd_verified_roster_relink(OLD.class_id,OLD.linked_student_id,NEW.linked_student_id),false) THEN
    IF EXISTS(SELECT 1 FROM public.vocadash_assignments a WHERE a.class_id=OLD.class_id AND OLD.linked_student_id=ANY(a.target_student_ids))
       OR EXISTS(SELECT 1 FROM public.vocadash_progress p JOIN public.vocadash_assignments a ON a.id=p.assignment_id WHERE a.class_id=OLD.class_id AND p.student_id=OLD.linked_student_id) THEN
      RAISE EXCEPTION 'Use the verified roster join to transfer VocaDash records';
    END IF;
    RETURN NEW;
  END IF;
  FOR v_id IN SELECT u.sid FROM unnest(ARRAY[OLD.linked_student_id,NEW.linked_student_id]) u(sid) ORDER BY u.sid LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('vd-seat:'||OLD.class_id::text||':'||v_id::text,0));
  END LOOP;
  -- Two different histories require explicit reconciliation. Fail atomically
  -- rather than dropping or overwriting either student's record.
  IF EXISTS (
    SELECT 1 FROM public.vocadash_progress p
    JOIN public.vocadash_assignments a ON a.id=p.assignment_id
    JOIN public.vocadash_progress d ON d.assignment_id=p.assignment_id AND d.student_id=NEW.linked_student_id
    WHERE a.class_id=OLD.class_id AND p.student_id=OLD.linked_student_id
  ) THEN
    RAISE EXCEPTION 'VocaDash histories overlap; ask the teacher to reconcile the accounts';
  END IF;
  UPDATE public.vocadash_assignments a
    SET target_student_ids=CASE WHEN NEW.linked_student_id=ANY(a.target_student_ids)
      THEN array_remove(a.target_student_ids,OLD.linked_student_id)
      ELSE array_replace(a.target_student_ids,OLD.linked_student_id,NEW.linked_student_id) END
    WHERE a.class_id=OLD.class_id AND OLD.linked_student_id=ANY(a.target_student_ids);
  UPDATE public.vocadash_progress p SET student_id=NEW.linked_student_id
    FROM public.vocadash_assignments a
    WHERE p.assignment_id=a.id AND a.class_id=OLD.class_id AND p.student_id=OLD.linked_student_id;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION private.vd_follow_roster_account_relink() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS vd_follow_roster_account_relink ON public.class_roster;
CREATE TRIGGER vd_follow_roster_account_relink BEFORE UPDATE OF linked_student_id ON public.class_roster
FOR EACH ROW WHEN (OLD.linked_student_id IS NOT NULL AND NEW.linked_student_id IS NOT NULL AND OLD.linked_student_id IS DISTINCT FROM NEW.linked_student_id)
EXECUTE FUNCTION private.vd_follow_roster_account_relink();

