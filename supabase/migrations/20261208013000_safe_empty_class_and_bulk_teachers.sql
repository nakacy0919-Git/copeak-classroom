-- A shared assignment link is not owned content; the FK removes only that link.
CREATE OR REPLACE FUNCTION private.copeak_guard_class_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.class_roster WHERE class_id=OLD.id)
 OR EXISTS(SELECT 1 FROM public.class_members WHERE class_id=OLD.id)
 OR EXISTS(SELECT 1 FROM public.assignments WHERE class_id=OLD.id)
 OR EXISTS(SELECT 1 FROM public.student_assignment_progress WHERE class_id=OLD.id)
 OR EXISTS(SELECT 1 FROM public.picspeak_assignments WHERE class_id=OLD.id)
 OR EXISTS(SELECT 1 FROM public.picspeak_attempts WHERE class_id=OLD.id)
 OR EXISTS(SELECT 1 FROM public.class_teachers WHERE class_id=OLD.id AND teacher_id<>OLD.teacher_id)
 THEN RAISE EXCEPTION '名簿・所属生徒・作成課題・成績・共同担当者が存在するクラスは削除できません。' USING ERRCODE='23503'; END IF;
 RETURN OLD;
END; $$;

CREATE OR REPLACE FUNCTION public.add_class_teachers_bulk(p_class_ids uuid[], p_emails text[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid := auth.uid(); v_class uuid; v_email text; v_teacher uuid; v_count integer;
BEGIN
 IF v_user IS NULL OR NOT public.is_approved_teacher(v_user) THEN
   RAISE EXCEPTION '承認済みの教師のみ操作できます。' USING ERRCODE='42501';
 END IF;
 IF coalesce(cardinality(p_class_ids),0) NOT BETWEEN 1 AND 100 OR coalesce(cardinality(p_emails),0) NOT BETWEEN 1 AND 50 THEN
   RAISE EXCEPTION 'クラスとメールアドレスを選択してください（最大100クラス・50名）。';
 END IF;
 -- Validate all targets before granting any access. Lock classes against concurrent deletion.
 FOR v_class IN SELECT DISTINCT x FROM unnest(p_class_ids) x ORDER BY x LOOP
   PERFORM 1 FROM public.classes WHERE id=v_class AND teacher_id=v_user FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION '主担当のクラスのみ選択できます。' USING ERRCODE='42501'; END IF;
 END LOOP;
 FOR v_email IN SELECT DISTINCT lower(btrim(x)) FROM unnest(p_emails) x LOOP
   SELECT u.id INTO v_teacher FROM auth.users u WHERE lower(u.email)=v_email AND public.is_approved_teacher(u.id);
   IF v_teacher IS NULL THEN RAISE EXCEPTION '登録・承認済みの教師が見つかりません: %',v_email; END IF;
   IF v_teacher=v_user THEN RAISE EXCEPTION '主担当自身は追加できません: %',v_email; END IF;
 END LOOP;
 INSERT INTO public.class_teachers(class_id,teacher_id,added_by)
 SELECT DISTINCT c.id,u.id,v_user
 FROM unnest(p_class_ids) c(id)
 CROSS JOIN unnest(p_emails) e(email)
 JOIN auth.users u ON lower(u.email)=lower(btrim(e.email))
 WHERE public.is_approved_teacher(u.id) AND u.id<>v_user
 ON CONFLICT(class_id,teacher_id) DO NOTHING;
 GET DIAGNOSTICS v_count=ROW_COUNT;
 RETURN v_count;
END; $$;
REVOKE ALL ON FUNCTION public.add_class_teachers_bulk(uuid[],text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_class_teachers_bulk(uuid[],text[]) TO authenticated;
