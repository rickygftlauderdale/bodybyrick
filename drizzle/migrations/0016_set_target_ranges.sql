ALTER TABLE public.program_sets
  ADD COLUMN rest_sec integer CHECK (rest_sec >= 0),
  ADD COLUMN rest_max_sec integer,
  ADD COLUMN rpe_max numeric CHECK (rpe_max BETWEEN 0 AND 10),
  ADD COLUMN rir_max numeric,
  ADD COLUMN duration_max_sec integer,
  ADD COLUMN per_side text CHECK (per_side IN ('leg','side','arm')),
  ADD CONSTRAINT program_sets_rest_range CHECK (rest_max_sec >= rest_sec),
  ADD CONSTRAINT program_sets_rpe_range CHECK (rpe_max >= rpe),
  ADD CONSTRAINT program_sets_rir_range CHECK (rir_max >= rir),
  ADD CONSTRAINT program_sets_duration_range CHECK (duration_max_sec >= duration_sec);
ALTER TABLE public.client_sets
  ADD COLUMN rest_sec integer CHECK (rest_sec >= 0),
  ADD COLUMN rest_max_sec integer,
  ADD COLUMN rpe_max numeric CHECK (rpe_max BETWEEN 0 AND 10),
  ADD COLUMN rir_max numeric,
  ADD COLUMN duration_max_sec integer,
  ADD COLUMN per_side text CHECK (per_side IN ('leg','side','arm')),
  ADD CONSTRAINT client_sets_rest_range CHECK (rest_max_sec >= rest_sec),
  ADD CONSTRAINT client_sets_rpe_range CHECK (rpe_max >= rpe),
  ADD CONSTRAINT client_sets_rir_range CHECK (rir_max >= rir),
  ADD CONSTRAINT client_sets_duration_range CHECK (duration_max_sec >= duration_sec);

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
INSERT INTO client_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rpe_max,rir,rir_max,pct_1rm,rest_sec,rest_max_sec,per_side,note,source_set_id) SELECT eid,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rpe_max,rir,rir_max,pct_1rm,rest_sec,rest_max_sec,per_side,note,id FROM program_sets WHERE exercise_row_id=e.id;
END LOOP; END LOOP; RETURN wid;
END $$;
REVOKE ALL ON FUNCTION public.copy_program_workout(uuid,uuid,date) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.copy_program_workout(uuid,uuid,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.duplicate_program_workout(_workout uuid,_program uuid,_week integer,_day integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w record; b record; e record; wid uuid; bid uuid; eid uuid; BEGIN
SELECT pw.* INTO w FROM program_workouts pw JOIN programs p ON p.id=pw.program_id WHERE pw.id=_workout AND p.coach_id=auth.uid();
IF NOT FOUND OR NOT has_role(auth.uid(),'coach') OR NOT EXISTS(SELECT 1 FROM programs WHERE id=_program AND coach_id=auth.uid()) THEN RAISE EXCEPTION 'Program not available.'; END IF;
INSERT INTO program_workouts(program_id,week,day,title,instructions) VALUES(_program,_week,_day,w.title,w.instructions) RETURNING id INTO wid;
FOR b IN SELECT * FROM program_blocks WHERE workout_id=w.id LOOP
INSERT INTO program_blocks(workout_id,position,label,section_type,kind) VALUES(wid,b.position,b.label,b.section_type,b.kind) RETURNING id INTO bid;
FOR e IN SELECT * FROM program_exercises WHERE block_id=b.id LOOP
INSERT INTO program_exercises(block_id,position,exercise_id,name,instructions,notes) VALUES(bid,e.position,e.exercise_id,e.name,e.instructions,e.notes) RETURNING id INTO eid;
INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rpe_max,rir,rir_max,pct_1rm,rest_sec,rest_max_sec,per_side,note) SELECT eid,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rpe_max,rir,rir_max,pct_1rm,rest_sec,rest_max_sec,per_side,note FROM program_sets WHERE exercise_row_id=e.id;
END LOOP; END LOOP; RETURN wid;
END $$;
REVOKE ALL ON FUNCTION public.duplicate_program_workout(uuid,uuid,integer,integer) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.duplicate_program_workout(uuid,uuid,integer,integer) TO authenticated;