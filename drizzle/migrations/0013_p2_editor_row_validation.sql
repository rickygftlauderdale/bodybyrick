CREATE OR REPLACE FUNCTION public.save_workout_changes(_client boolean,_changes jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE names text[]; i int; tbl text; changes jsonb; row_data jsonb; cols text; deleted text; affected int; BEGIN
IF NOT has_role(auth.uid(),'coach') THEN RAISE EXCEPTION 'Coach access required.'; END IF;
names:=CASE WHEN _client THEN ARRAY['client_workouts','client_blocks','client_exercises','client_sets'] ELSE ARRAY['program_workouts','program_blocks','program_exercises','program_sets'] END;
FOR i IN REVERSE 4..2 LOOP tbl:=names[i];changes:=_changes->(i-1);
FOR deleted IN SELECT jsonb_array_elements_text(changes->'deleted') LOOP EXECUTE format('DELETE FROM public.%I WHERE id=$1',tbl) USING deleted::uuid; END LOOP; END LOOP;
FOR i IN 1..4 LOOP tbl:=names[i];changes:=_changes->(i-1);
FOR row_data IN SELECT jsonb_array_elements(changes->'updated') LOOP
SELECT string_agg(format('%I',key),',') INTO cols FROM jsonb_object_keys(row_data) key WHERE key<>'id';
IF cols IS NOT NULL THEN EXECUTE format('UPDATE public.%I SET (%s)=(SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1)) WHERE id=$2',tbl,cols,cols,tbl) USING row_data,(row_data->>'id')::uuid; GET DIAGNOSTICS affected=ROW_COUNT;
IF affected<>1 THEN RAISE EXCEPTION 'Workout changed or is no longer available. Reload before saving.'; END IF; END IF; END LOOP;
FOR row_data IN SELECT jsonb_array_elements(changes->'inserted') LOOP
SELECT string_agg(format('%I',key),',') INTO cols FROM jsonb_object_keys(row_data) key;
EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1)',tbl,cols,cols,tbl) USING row_data; END LOOP; END LOOP; END $$;