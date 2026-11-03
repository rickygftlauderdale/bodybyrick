CREATE OR REPLACE FUNCTION public.copy_program_workout(_source uuid,_client uuid,_date date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w record; b record; e record; wid uuid; bid uuid; eid uuid;
BEGIN
SELECT pw.*,p.coach_id,p.name AS program_name,p.cover_url INTO w FROM program_workouts pw JOIN programs p ON p.id=pw.program_id WHERE pw.id=_source;
IF NOT FOUND OR w.coach_id IS DISTINCT FROM auth.uid() OR NOT has_role(auth.uid(),'coach') OR NOT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=_client AND status='active') THEN RAISE EXCEPTION 'Only Coach Rick can assign programs to his active clients.'; END IF;
INSERT INTO client_workouts(coach_id,client_id,source_program_workout_id,program_name,cover_url,week,day,scheduled_date,title,instructions) VALUES(w.coach_id,_client,w.id,w.program_name,w.cover_url,w.week,w.day,_date,w.title,w.instructions) RETURNING id INTO wid;
FOR b IN SELECT * FROM program_blocks WHERE workout_id=w.id ORDER BY position LOOP
INSERT INTO client_blocks(workout_id,position,label,section_type,kind,source_block_id) VALUES(wid,b.position,b.label,b.section_type,b.kind,b.id) RETURNING id INTO bid;
FOR e IN SELECT * FROM program_exercises WHERE block_id=b.id ORDER BY position LOOP
INSERT INTO client_exercises(block_id,position,exercise_id,name,instructions,notes,source_exercise_id) VALUES(bid,e.position,e.exercise_id,e.name,e.instructions,e.notes,e.id) RETURNING id INTO eid;
INSERT INTO client_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,target_weight_kg,rpe,rir,pct_1rm,note,source_set_id) SELECT eid,set_number,reps_min,reps_max,duration_sec,target_weight_kg,rpe,rir,pct_1rm,note,id FROM program_sets WHERE exercise_row_id=e.id;
END LOOP; END LOOP; RETURN wid;
END $$;
REVOKE ALL ON FUNCTION public.copy_program_workout(uuid,uuid,date) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.copy_program_workout(uuid,uuid,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.assign_program(_program uuid,_client uuid,_start_date date) RETURNS SETOF uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w record; BEGIN
IF _start_date IS NULL OR NOT EXISTS(SELECT 1 FROM programs WHERE id=_program AND coach_id=auth.uid()) OR NOT has_role(auth.uid(),'coach') OR NOT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=_client AND status='active') THEN RAISE EXCEPTION 'Only Coach Rick can assign programs to his active clients.'; END IF;
PERFORM 1 FROM programs WHERE id=_program FOR UPDATE;
IF NOT EXISTS(SELECT 1 FROM program_workouts WHERE program_id=_program) THEN RAISE EXCEPTION 'Add at least one workout before assigning.'; END IF;
FOR w IN SELECT id,week,day FROM program_workouts WHERE program_id=_program ORDER BY week,day LOOP RETURN NEXT copy_program_workout(w.id,_client,_start_date+((w.week-1)*7+w.day-1)); END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.assign_program(uuid,uuid,date) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.assign_program(uuid,uuid,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.duplicate_program_workout(_workout uuid,_program uuid,_week integer,_day integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w record; b record; e record; wid uuid; bid uuid; eid uuid; BEGIN
SELECT pw.* INTO w FROM program_workouts pw JOIN programs p ON p.id=pw.program_id WHERE pw.id=_workout AND p.coach_id=auth.uid();
IF NOT FOUND OR NOT has_role(auth.uid(),'coach') OR NOT EXISTS(SELECT 1 FROM programs WHERE id=_program AND coach_id=auth.uid()) THEN RAISE EXCEPTION 'Program not available.'; END IF;
INSERT INTO program_workouts(program_id,week,day,title,instructions) VALUES(_program,_week,_day,w.title,w.instructions) RETURNING id INTO wid;
FOR b IN SELECT * FROM program_blocks WHERE workout_id=w.id LOOP
INSERT INTO program_blocks(workout_id,position,label,section_type,kind) VALUES(wid,b.position,b.label,b.section_type,b.kind) RETURNING id INTO bid;
FOR e IN SELECT * FROM program_exercises WHERE block_id=b.id LOOP
INSERT INTO program_exercises(block_id,position,exercise_id,name,instructions,notes) VALUES(bid,e.position,e.exercise_id,e.name,e.instructions,e.notes) RETURNING id INTO eid;
INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,target_weight_kg,rpe,rir,pct_1rm,note) SELECT eid,set_number,reps_min,reps_max,duration_sec,target_weight_kg,rpe,rir,pct_1rm,note FROM program_sets WHERE exercise_row_id=e.id;
END LOOP; END LOOP; RETURN wid;
END $$;
REVOKE ALL ON FUNCTION public.duplicate_program_workout(uuid,uuid,integer,integer) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.duplicate_program_workout(uuid,uuid,integer,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.duplicate_program(_program uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid uuid; w record; BEGIN
IF NOT has_role(auth.uid(),'coach') THEN RAISE EXCEPTION 'Coach access required.'; END IF;
INSERT INTO programs(coach_id,name,description,cover_url) SELECT coach_id,name||' (copy)',description,cover_url FROM programs WHERE id=_program AND coach_id=auth.uid() RETURNING id INTO pid;
IF pid IS NULL THEN RAISE EXCEPTION 'Program not available.'; END IF;
FOR w IN SELECT * FROM program_workouts WHERE program_id=_program LOOP PERFORM duplicate_program_workout(w.id,pid,w.week,w.day); END LOOP; RETURN pid;
END $$;
REVOKE ALL ON FUNCTION public.duplicate_program(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.duplicate_program(uuid) TO authenticated;