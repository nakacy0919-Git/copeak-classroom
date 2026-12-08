-- Keep each class's assignment and results independent while creating the batch atomically.
CREATE OR REPLACE FUNCTION public.picspeak_create_class_batch(p_class_ids uuid[], p_assignment jsonb, p_publish boolean DEFAULT false)
RETURNS uuid[] LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_class uuid; v_id uuid; v_ids uuid[] := ARRAY[]::uuid[]; v_a public.picspeak_assignments%rowtype;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved_teacher(auth.uid()) THEN
   RAISE EXCEPTION '承認済みの教師のみ操作できます。' USING ERRCODE='42501';
 END IF;
 IF coalesce(cardinality(p_class_ids),0) NOT BETWEEN 1 AND 100 OR p_publish IS NULL THEN RAISE EXCEPTION '配布先クラスを選択してください。'; END IF;
 v_a := jsonb_populate_record(NULL::public.picspeak_assignments,p_assignment);
 IF v_a.audience_type IS DISTINCT FROM 'class' THEN RAISE EXCEPTION '複数クラス配信はクラス全員のみ対応します。'; END IF;
 FOR v_class IN SELECT DISTINCT x FROM unnest(p_class_ids) x ORDER BY x LOOP
   IF v_class IS NULL OR NOT public.is_teacher_of_class(v_class) THEN RAISE EXCEPTION '配布権限がないクラスです。' USING ERRCODE='42501'; END IF;
   INSERT INTO public.picspeak_assignments(class_id,title,theme_id,mode,level,time_limit,pass_percent,pass_seconds,pass_correct,pass_reading_percent,pass_picture_percent,pass_qa_rating,audience_type,release_at,due_at,is_published)
   VALUES(v_class,v_a.title,v_a.theme_id,v_a.mode,v_a.level,v_a.time_limit,v_a.pass_percent,v_a.pass_seconds,v_a.pass_correct,v_a.pass_reading_percent,v_a.pass_picture_percent,v_a.pass_qa_rating,'class',v_a.release_at,v_a.due_at,false)
   RETURNING id INTO v_id;
   v_ids := array_append(v_ids,v_id);
 END LOOP;
 IF p_publish THEN
   UPDATE public.picspeak_assignments SET is_published=true WHERE id=ANY(v_ids);
   IF NOT FOUND THEN RAISE EXCEPTION '公開できませんでした。'; END IF;
 END IF;
 RETURN v_ids;
END; $$;
REVOKE ALL ON FUNCTION public.picspeak_create_class_batch(uuid[],jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.picspeak_create_class_batch(uuid[],jsonb,boolean) TO authenticated;
