INSERT INTO programs(id,coach_id,name,description,created_at) SELECT id,coach_id,name,description,created_at FROM workout_templates;
INSERT INTO program_workouts(id,program_id,week,day,title,instructions) SELECT id,id,1,1,name,description FROM workout_templates;
INSERT INTO program_blocks(id,workout_id,position,label) SELECT id,template_id,position,chr(65+(position%26)) FROM template_exercises;
INSERT INTO program_exercises(id,block_id,position,name,instructions) SELECT id,id,0,name,instructions FROM template_exercises;
CREATE FUNCTION public.parse_legacy_prescription(_text text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$ DECLARE v text:=trim(_text); m text[]; low int; high int; BEGIN
m:=regexp_match(v,'^([0-9]+):([0-5][0-9])$'); IF m IS NOT NULL THEN RETURN jsonb_build_object('duration_sec',m[1]::int*60+m[2]::int,'note',''); END IF;
m:=regexp_match(v,'^([1-9][0-9]*)( *- *([1-9][0-9]*))?$'); IF m IS NOT NULL THEN low:=m[1]::int; high:=coalesce(m[3],m[1])::int; IF high>=low THEN RETURN jsonb_build_object('reps_min',low,'reps_max',high,'note',''); END IF; END IF;
RETURN jsonb_build_object('note',_text); END $$;
INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,note) SELECT t.id,n,(v->>'reps_min')::int,(v->>'reps_max')::int,(v->>'duration_sec')::int,v->>'note' FROM template_exercises t CROSS JOIN LATERAL generate_series(1,t.target_sets) n CROSS JOIN LATERAL (SELECT parse_legacy_prescription(t.target_reps) AS v) parsed;
DO $$ DECLARE a record; b record; e record; bid uuid; eid uuid; BEGIN
FOR a IN SELECT old_a.*,t.name,t.description FROM assignments old_a JOIN workout_templates t ON t.id=old_a.template_id LOOP
INSERT INTO client_workouts(id,coach_id,client_id,source_program_workout_id,program_name,title,instructions,scheduled_date,status,legacy_assignment_id) VALUES(a.id,a.coach_id,a.client_id,a.template_id,a.name,a.name,concat_ws(E'\n',a.description,nullif(a.note,'')),a.scheduled_date,a.status,a.id);
FOR b IN SELECT * FROM program_blocks WHERE workout_id=a.template_id LOOP
INSERT INTO client_blocks(workout_id,position,label,section_type,kind,source_block_id) VALUES(a.id,b.position,b.label,b.section_type,b.kind,b.id) RETURNING id INTO bid;
FOR e IN SELECT * FROM program_exercises WHERE block_id=b.id LOOP
INSERT INTO client_exercises(block_id,position,exercise_id,name,instructions,notes,source_exercise_id) VALUES(bid,e.position,e.exercise_id,e.name,e.instructions,e.notes,e.id) RETURNING id INTO eid;
INSERT INTO client_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,target_weight_kg,rpe,rir,pct_1rm,note,source_set_id) SELECT eid,set_number,reps_min,reps_max,duration_sec,target_weight_kg,rpe,rir,pct_1rm,note,id FROM program_sets WHERE exercise_row_id=e.id;
END LOOP; END LOOP; END LOOP; END $$;
UPDATE workout_sessions s SET client_workout_id=w.id FROM client_workouts w WHERE w.legacy_assignment_id=s.assignment_id;
UPDATE session_sets ss SET client_set_id=cs.id FROM workout_sessions s,client_blocks b,client_exercises e,client_sets cs WHERE ss.session_id=s.id AND b.workout_id=s.client_workout_id AND b.position=ss.exercise_position AND e.block_id=b.id AND cs.exercise_row_id=e.id AND cs.set_number=ss.set_number;
COMMENT ON TABLE public.workout_templates IS 'DEPRECATED: replaced by programs/program_workouts; retained for historical compatibility.';
COMMENT ON TABLE public.template_exercises IS 'DEPRECATED: replaced by program blocks/exercises/sets.';
COMMENT ON TABLE public.assignments IS 'DEPRECATED: replaced by independent client_workouts copies.';
CREATE OR REPLACE FUNCTION public.guard_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cname text; w record; BEGIN
IF tg_op='INSERT' THEN
new.coach_id:=coach_of(new.client_id);
IF new.client_workout_id IS NOT NULL THEN
SELECT * INTO w FROM client_workouts WHERE id=new.client_workout_id AND client_id=new.client_id;
IF NOT FOUND OR (auth.uid() IS NOT NULL AND (auth.uid()<>new.client_id OR NOT EXISTS(SELECT 1 FROM coach_clients WHERE client_id=new.client_id AND coach_id=w.coach_id AND (status='active' OR (status='leaving' AND ends_at>now()))))) THEN RAISE EXCEPTION 'Workout not available.'; END IF;
new.coach_id:=w.coach_id; new.name:=coalesce(nullif(w.title,''),'Week '||w.week||' Day '||w.day);
END IF;
IF auth.uid() IS NOT NULL THEN new.status:='in_progress'; new.coach_feedback:=''; new.feedback_at:=NULL; new.submitted_at:=NULL; END IF; RETURN new;
END IF;
IF auth.uid() IS NULL THEN RETURN new; END IF;
IF auth.uid()=old.client_id THEN
IF old.status='submitted' THEN RAISE EXCEPTION 'Submitted workouts cannot be edited.'; END IF;
new.coach_feedback:=old.coach_feedback; new.feedback_at:=old.feedback_at; new.client_id:=old.client_id; new.coach_id:=old.coach_id;
new.client_workout_id:=old.client_workout_id; new.assignment_id:=old.assignment_id; new.template_id:=old.template_id; new.name:=old.name; new.session_date:=old.session_date; new.created_at:=old.created_at; new.submitted_at:=old.submitted_at;
IF new.status='submitted' AND old.status<>'submitted' THEN
new.submitted_at:=now(); UPDATE assignments SET status='submitted' WHERE id=new.assignment_id AND client_id=new.client_id; UPDATE client_workouts SET status='submitted' WHERE id=new.client_workout_id AND client_id=new.client_id;
SELECT full_name INTO cname FROM profiles WHERE id=new.client_id;
INSERT INTO notifications(user_id,title,body,link) VALUES(new.coach_id,coalesce(nullif(cname,''),'A client')||' submitted a workout',new.name,'/coach/sessions/'||new.id);
END IF;
ELSE
IF new.coach_feedback IS DISTINCT FROM old.coach_feedback THEN new.feedback_at:=now(); END IF;
new:=jsonb_populate_record(old,jsonb_build_object('coach_feedback',new.coach_feedback,'feedback_at',new.feedback_at));
IF new.coach_feedback<>'' AND new.coach_feedback IS DISTINCT FROM old.coach_feedback THEN INSERT INTO notifications(user_id,title,body,link) VALUES(new.client_id,'Coach feedback on '||new.name,left(new.coach_feedback,140),'/client/history/'||new.id); END IF;
END IF; RETURN new; END $$;