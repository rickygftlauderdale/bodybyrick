ALTER TABLE public.client_workouts DROP CONSTRAINT IF EXISTS client_workouts_status_check;
ALTER TABLE public.client_workouts ADD CONSTRAINT client_workouts_status_check CHECK (status IN ('assigned','submitted','skipped'));

CREATE POLICY client_move_own_copies ON public.client_workouts FOR UPDATE TO authenticated
USING (client_id = auth.uid() AND EXISTS (SELECT 1 FROM public.coach_clients l WHERE l.client_id = auth.uid() AND l.coach_id = client_workouts.coach_id AND (l.status = 'active' OR (l.status = 'leaving' AND l.ends_at > now()))))
WITH CHECK (client_id = auth.uid());

-- Clients may only move (scheduled_date) and skip/unskip their own workouts; original_date records the first date.
CREATE OR REPLACE FUNCTION public.guard_client_workout_edit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF new.scheduled_date IS DISTINCT FROM old.scheduled_date THEN
    new.original_date := coalesce(old.original_date, old.scheduled_date);
  ELSE
    new.original_date := old.original_date;
  END IF;
  -- Coaches, and internal updates from other triggers (e.g. session submission), keep full access.
  IF auth.uid() IS NULL OR auth.uid() <> old.client_id OR pg_trigger_depth() > 1 THEN
    IF has_role(auth.uid(), 'coach') AND new.original_date IS DISTINCT FROM old.original_date AND new.scheduled_date IS NOT DISTINCT FROM old.scheduled_date THEN
      RETURN new;
    END IF;
    RETURN new;
  END IF;
  IF to_jsonb(new) - ARRAY['scheduled_date','original_date','status'] <> to_jsonb(old) - ARRAY['scheduled_date','original_date','status'] THEN
    RAISE EXCEPTION 'You can only move or skip your workouts.';
  END IF;
  IF new.status IS DISTINCT FROM old.status AND NOT (old.status IN ('assigned','skipped') AND new.status IN ('assigned','skipped')) THEN
    RAISE EXCEPTION 'You can only skip or unskip a workout that has not been submitted.';
  END IF;
  RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.guard_client_workout_edit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_client_workout_edit BEFORE UPDATE ON public.client_workouts FOR EACH ROW EXECUTE FUNCTION public.guard_client_workout_edit();

-- Started copies: dates and status may change (move/skip); prescriptions stay locked.
CREATE OR REPLACE FUNCTION public.guard_started_workout_copy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE wid uuid; row_json jsonb; old_json jsonb; BEGIN
row_json:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(old) ELSE to_jsonb(new) END;
IF TG_TABLE_NAME='client_workouts' THEN wid:=(row_json->>'id')::uuid;
ELSIF TG_TABLE_NAME='client_blocks' THEN wid:=(row_json->>'workout_id')::uuid;
ELSIF TG_TABLE_NAME='client_exercises' THEN SELECT workout_id INTO wid FROM client_blocks WHERE id=(row_json->>'block_id')::uuid;
ELSE SELECT b.workout_id INTO wid FROM client_exercises e JOIN client_blocks b ON b.id=e.block_id WHERE e.id=(row_json->>'exercise_row_id')::uuid; END IF;
IF EXISTS(SELECT 1 FROM workout_sessions WHERE client_workout_id=wid) THEN
IF TG_OP='UPDATE' THEN
old_json:=to_jsonb(old);
IF TG_TABLE_NAME='client_workouts' AND row_json-ARRAY['status','source_program_workout_id','scheduled_date','original_date']=old_json-ARRAY['status','source_program_workout_id','scheduled_date','original_date'] THEN RETURN new; END IF;
IF row_json-ARRAY['source_block_id','source_exercise_id','source_set_id','exercise_id']=old_json-ARRAY['source_block_id','source_exercise_id','source_set_id','exercise_id'] THEN RETURN new; END IF;
END IF;
RAISE EXCEPTION 'This workout has already started. Its prescriptions are kept unchanged to protect the log.';
END IF;
IF TG_OP='DELETE' THEN RETURN old; END IF; RETURN new; END $$;