CREATE FUNCTION public.save_workout_changes(_client boolean,_changes jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE names text[]; i int; tbl text; changes jsonb; row_data jsonb; cols text; deleted text; BEGIN
IF NOT has_role(auth.uid(),'coach') THEN RAISE EXCEPTION 'Coach access required.'; END IF;
names:=CASE WHEN _client THEN ARRAY['client_workouts','client_blocks','client_exercises','client_sets'] ELSE ARRAY['program_workouts','program_blocks','program_exercises','program_sets'] END;
FOR i IN REVERSE 4..2 LOOP
 tbl:=names[i]; changes:=_changes->(i-1);
 FOR deleted IN SELECT jsonb_array_elements_text(changes->'deleted') LOOP EXECUTE format('DELETE FROM public.%I WHERE id=$1',tbl) USING deleted::uuid; END LOOP;
END LOOP;
FOR i IN 1..4 LOOP
 tbl:=names[i];changes:=_changes->(i-1);
 FOR row_data IN SELECT jsonb_array_elements(changes->'updated') LOOP
  SELECT string_agg(format('%I',key),',') INTO cols FROM jsonb_object_keys(row_data) key WHERE key<>'id';
  IF cols IS NOT NULL THEN EXECUTE format('UPDATE public.%I SET (%s)=(SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1)) WHERE id=$2',tbl,cols,cols,tbl) USING row_data,(row_data->>'id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout changed or is no longer available. Reload before saving.'; END IF; END IF;
 END LOOP;
 FOR row_data IN SELECT jsonb_array_elements(changes->'inserted') LOOP
  SELECT string_agg(format('%I',key),',') INTO cols FROM jsonb_object_keys(row_data) key;
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1)',tbl,cols,cols,tbl) USING row_data;
 END LOOP;
END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.save_workout_changes(boolean,jsonb) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.save_workout_changes(boolean,jsonb) TO authenticated;
ALTER TABLE public.session_sets ADD COLUMN duration_sec integer CHECK(duration_sec>=0);
CREATE FUNCTION public.can_read_client_workout(_workout uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM client_workouts w JOIN coach_clients l ON l.client_id=w.client_id AND l.coach_id=w.coach_id WHERE w.id=_workout AND w.client_id=auth.uid() AND (l.status='active' OR (l.status='leaving' AND l.ends_at>now()))) $$;
REVOKE ALL ON FUNCTION public.can_read_client_workout(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.can_read_client_workout(uuid) TO authenticated;
ALTER POLICY client_copy_blocks ON public.client_blocks USING(public.can_read_client_workout(workout_id));
ALTER POLICY client_copy_exercises ON public.client_exercises USING(EXISTS(SELECT 1 FROM public.client_blocks b WHERE b.id=block_id AND public.can_read_client_workout(b.workout_id)));
ALTER POLICY client_copy_sets ON public.client_sets USING(EXISTS(SELECT 1 FROM public.client_exercises e JOIN public.client_blocks b ON b.id=e.block_id WHERE e.id=exercise_row_id AND public.can_read_client_workout(b.workout_id)));