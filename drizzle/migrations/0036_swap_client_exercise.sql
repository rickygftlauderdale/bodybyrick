ALTER TABLE public.client_exercises ADD COLUMN IF NOT EXISTS original_exercise_name text, ADD COLUMN IF NOT EXISTS original_exercise_id uuid REFERENCES public.exercises(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS swapped_at timestamptz, ADD COLUMN IF NOT EXISTS swapped_by uuid;

CREATE OR REPLACE FUNCTION public.guard_started_workout_copy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE wid uuid; row_json jsonb; old_json jsonb; BEGIN
row_json:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(old) ELSE to_jsonb(new) END;
IF TG_TABLE_NAME='client_workouts' THEN wid:=(row_json->>'id')::uuid;
ELSIF TG_TABLE_NAME='client_blocks' THEN wid:=(row_json->>'workout_id')::uuid;
ELSIF TG_TABLE_NAME='client_exercises' THEN SELECT workout_id INTO wid FROM client_blocks WHERE id=(row_json->>'block_id')::uuid;
ELSE SELECT b.workout_id INTO wid FROM client_exercises e JOIN client_blocks b ON b.id=e.block_id WHERE e.id=(row_json->>'exercise_row_id')::uuid; END IF;
IF EXISTS(SELECT 1 FROM workout_sessions WHERE client_workout_id=wid) THEN
IF current_setting('bbr.allow_exercise_swap',true)='1'
 AND EXISTS(SELECT 1 FROM client_workouts WHERE id=wid AND client_id=auth.uid() AND status<>'submitted')
 AND NOT EXISTS(SELECT 1 FROM workout_sessions WHERE client_workout_id=wid AND status='submitted') THEN
 IF TG_TABLE_NAME='client_exercises' AND TG_OP='UPDATE' AND row_json->>'id'=current_setting('bbr.swap_exercise_row',true)
 AND row_json-ARRAY['name','exercise_id','instructions','notes','original_exercise_name','original_exercise_id','swapped_at','swapped_by']=to_jsonb(old)-ARRAY['name','exercise_id','instructions','notes','original_exercise_name','original_exercise_id','swapped_at','swapped_by'] THEN RETURN new; END IF;
 IF TG_TABLE_NAME='client_sets' AND row_json->>'exercise_row_id'=current_setting('bbr.swap_exercise_row',true) THEN
 IF TG_OP='DELETE' THEN RETURN old; END IF;
 IF TG_OP='INSERT' OR row_json-ARRAY['set_number','reps_min','reps_max','duration_sec','duration_max_sec','target_weight_kg','rpe','rpe_max','rir','rir_max','pct_1rm','rest_sec','rest_max_sec','per_side','note']=to_jsonb(old)-ARRAY['set_number','reps_min','reps_max','duration_sec','duration_max_sec','target_weight_kg','rpe','rpe_max','rir','rir_max','pct_1rm','rest_sec','rest_max_sec','per_side','note'] THEN RETURN new; END IF;
 END IF;
END IF;
IF TG_OP='UPDATE' THEN
old_json:=to_jsonb(old);
IF TG_TABLE_NAME='client_workouts' AND row_json-ARRAY['status','source_program_workout_id','scheduled_date','original_date']=old_json-ARRAY['status','source_program_workout_id','scheduled_date','original_date'] THEN RETURN new; END IF;
IF row_json-ARRAY['source_block_id','source_exercise_id','source_set_id','exercise_id','original_exercise_id']=old_json-ARRAY['source_block_id','source_exercise_id','source_set_id','exercise_id','original_exercise_id'] THEN RETURN new; END IF;
END IF;
RAISE EXCEPTION 'This workout has already started. Its prescriptions are kept unchanged to protect the log.';
END IF;
IF TG_OP='DELETE' THEN RETURN old; END IF; RETURN new; END $$;

CREATE OR REPLACE FUNCTION public.swap_client_exercise(p_exercise_row_id uuid,p_new_exercise_id uuid DEFAULT null,p_custom_name text DEFAULT null,p_notes text DEFAULT null,p_sets jsonb DEFAULT null) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e client_exercises%ROWTYPE; w client_workouts%ROWTYPE; lib exercises%ROWTYPE; sid uuid; flat_position integer; target jsonb; updated client_exercises%ROWTYPE; result jsonb; previous_flag text:=current_setting('bbr.allow_exercise_swap',true); previous_row text:=current_setting('bbr.swap_exercise_row',true);
BEGIN
PERFORM set_config('bbr.allow_exercise_swap','1',true);
PERFORM set_config('bbr.swap_exercise_row',p_exercise_row_id::text,true);
SELECT cw.* INTO w FROM client_exercises ce JOIN client_blocks cb ON cb.id=ce.block_id JOIN client_workouts cw ON cw.id=cb.workout_id WHERE ce.id=p_exercise_row_id FOR UPDATE OF cw;
IF NOT FOUND THEN RAISE EXCEPTION 'Assigned exercise not found.'; END IF;
IF auth.uid() IS NULL OR w.client_id IS DISTINCT FROM auth.uid() OR NOT public.has_coaching_access() OR NOT EXISTS(SELECT 1 FROM coach_clients l WHERE l.client_id=w.client_id AND l.coach_id=w.coach_id AND (l.status='active' OR (l.status='leaving' AND l.ends_at>now()))) THEN RAISE EXCEPTION 'Only the assignee with coaching access can swap this exercise.'; END IF;
SELECT * INTO e FROM client_exercises WHERE id=p_exercise_row_id FOR UPDATE;
SELECT id INTO sid FROM workout_sessions WHERE client_workout_id=w.id FOR UPDATE;
IF w.status='submitted' OR EXISTS(SELECT 1 FROM workout_sessions WHERE client_workout_id=w.id AND status='submitted') THEN RAISE EXCEPTION 'Submitted workouts cannot be swapped.'; END IF;
IF (p_new_exercise_id IS NOT NULL) = (nullif(trim(p_custom_name),'') IS NOT NULL) THEN RAISE EXCEPTION 'Choose one library exercise or enter a custom name.'; END IF;
IF p_new_exercise_id IS NOT NULL THEN
 SELECT * INTO lib FROM exercises WHERE id=p_new_exercise_id AND public.can_read_exercise_owner(created_by);
 IF NOT FOUND THEN RAISE EXCEPTION 'Library exercise is not available.'; END IF;
END IF;
SELECT position INTO flat_position FROM (SELECT ce.id,(row_number() OVER(ORDER BY cb.position,ce.position,cb.id,ce.id)-1)::integer AS position FROM client_blocks cb JOIN client_exercises ce ON ce.block_id=cb.id WHERE cb.workout_id=w.id) flattened WHERE id=e.id;
UPDATE client_exercises SET original_exercise_name=coalesce(e.original_exercise_name,e.name),original_exercise_id=CASE WHEN e.original_exercise_name IS NULL THEN e.exercise_id ELSE e.original_exercise_id END,name=CASE WHEN p_new_exercise_id IS NULL THEN trim(p_custom_name) ELSE lib.name END,exercise_id=p_new_exercise_id,instructions=CASE WHEN p_new_exercise_id IS NULL THEN e.instructions ELSE concat_ws(E'\n',nullif(lib.instructions,''),nullif(lib.cues,'')) END,notes=coalesce(p_notes,e.notes),swapped_at=now(),swapped_by=auth.uid() WHERE id=e.id RETURNING * INTO updated;
IF sid IS NOT NULL THEN
 UPDATE session_sets SET exercise_name=updated.name WHERE session_id=sid AND (exercise_position=flat_position OR client_set_id IN (SELECT id FROM client_sets WHERE exercise_row_id=e.id));
END IF;
IF p_sets IS NOT NULL THEN
 IF jsonb_typeof(p_sets)<>'array' OR jsonb_array_length(p_sets)>100 THEN RAISE EXCEPTION 'Sets must be an array of at most 100 sets.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_sets) s WHERE jsonb_typeof(s)<>'object' OR (s->>'set_number') IS NULL) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_sets) s GROUP BY (s->>'set_number')::integer HAVING count(*)>1) THEN RAISE EXCEPTION 'Each set needs a unique positive set number.'; END IF;
 -- Reconcile by set number to retain links from already logged sets; removed targets become nullable links.
 DELETE FROM client_sets WHERE exercise_row_id=e.id AND set_number NOT IN (SELECT (s->>'set_number')::integer FROM jsonb_array_elements(p_sets) s);
 FOR target IN SELECT * FROM jsonb_array_elements(p_sets) LOOP
 UPDATE client_sets SET reps_min=(target->>'reps_min')::integer,reps_max=(target->>'reps_max')::integer,duration_sec=(target->>'duration_sec')::integer,duration_max_sec=(target->>'duration_max_sec')::integer,target_weight_kg=(target->>'target_weight_kg')::numeric,rpe=(target->>'rpe')::numeric,rpe_max=(target->>'rpe_max')::numeric,rir=(target->>'rir')::numeric,rir_max=(target->>'rir_max')::numeric,pct_1rm=(target->>'pct_1rm')::numeric,rest_sec=(target->>'rest_sec')::integer,rest_max_sec=(target->>'rest_max_sec')::integer,per_side=target->>'per_side',note=coalesce(target->>'note','') WHERE exercise_row_id=e.id AND set_number=(target->>'set_number')::integer;
 IF NOT FOUND THEN
 INSERT INTO client_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rpe_max,rir,rir_max,pct_1rm,rest_sec,rest_max_sec,per_side,note) VALUES(e.id,(target->>'set_number')::integer,(target->>'reps_min')::integer,(target->>'reps_max')::integer,(target->>'duration_sec')::integer,(target->>'duration_max_sec')::integer,(target->>'target_weight_kg')::numeric,(target->>'rpe')::numeric,(target->>'rpe_max')::numeric,(target->>'rir')::numeric,(target->>'rir_max')::numeric,(target->>'pct_1rm')::numeric,(target->>'rest_sec')::integer,(target->>'rest_max_sec')::integer,target->>'per_side',coalesce(target->>'note',''));
 END IF;
 END LOOP;
END IF;
SELECT jsonb_build_object('exercise',to_jsonb(updated),'sets',coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.set_number) FILTER(WHERE s.id IS NOT NULL),'[]'::jsonb)) INTO result FROM client_sets s WHERE s.exercise_row_id=e.id;
PERFORM set_config('bbr.allow_exercise_swap',coalesce(previous_flag,''),true); PERFORM set_config('bbr.swap_exercise_row',coalesce(previous_row,''),true);
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.swap_client_exercise(uuid,uuid,text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.swap_client_exercise(uuid,uuid,text,text,jsonb) TO authenticated;