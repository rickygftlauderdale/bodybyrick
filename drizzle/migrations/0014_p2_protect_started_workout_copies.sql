CREATE FUNCTION public.guard_started_workout_copy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE wid uuid; row_json jsonb; old_json jsonb; BEGIN
row_json:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(old) ELSE to_jsonb(new) END;
IF TG_TABLE_NAME='client_workouts' THEN wid:=(row_json->>'id')::uuid;
ELSIF TG_TABLE_NAME='client_blocks' THEN wid:=(row_json->>'workout_id')::uuid;
ELSIF TG_TABLE_NAME='client_exercises' THEN SELECT workout_id INTO wid FROM client_blocks WHERE id=(row_json->>'block_id')::uuid;
ELSE SELECT b.workout_id INTO wid FROM client_exercises e JOIN client_blocks b ON b.id=e.block_id WHERE e.id=(row_json->>'exercise_row_id')::uuid; END IF;
IF EXISTS(SELECT 1 FROM workout_sessions WHERE client_workout_id=wid) THEN
IF TG_OP='UPDATE' THEN
old_json:=to_jsonb(old);
IF TG_TABLE_NAME='client_workouts' AND row_json-ARRAY['status','source_program_workout_id']=old_json-ARRAY['status','source_program_workout_id'] THEN RETURN new; END IF;
IF row_json-ARRAY['source_block_id','source_exercise_id','source_set_id','exercise_id']=old_json-ARRAY['source_block_id','source_exercise_id','source_set_id','exercise_id'] THEN RETURN new; END IF;
END IF;
RAISE EXCEPTION 'This workout has already started. Its prescriptions are kept unchanged to protect the log.';
END IF;
IF TG_OP='DELETE' THEN RETURN old; END IF; RETURN new; END $$;
CREATE TRIGGER protect_started_workout BEFORE UPDATE OR DELETE ON public.client_workouts FOR EACH ROW EXECUTE FUNCTION public.guard_started_workout_copy();
CREATE TRIGGER protect_started_blocks BEFORE INSERT OR UPDATE OR DELETE ON public.client_blocks FOR EACH ROW EXECUTE FUNCTION public.guard_started_workout_copy();
CREATE TRIGGER protect_started_exercises BEFORE INSERT OR UPDATE OR DELETE ON public.client_exercises FOR EACH ROW EXECUTE FUNCTION public.guard_started_workout_copy();
CREATE TRIGGER protect_started_sets BEFORE INSERT OR UPDATE OR DELETE ON public.client_sets FOR EACH ROW EXECUTE FUNCTION public.guard_started_workout_copy();