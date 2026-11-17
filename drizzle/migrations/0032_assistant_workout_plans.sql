CREATE TABLE public.assistant_workout_plans(client_id uuid NOT NULL,request_id text NOT NULL CHECK(length(request_id) BETWEEN 1 AND 128),workout_id uuid NOT NULL REFERENCES public.client_workouts(id) ON DELETE CASCADE,response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(client_id,request_id));
GRANT ALL ON public.assistant_workout_plans TO service_role;
ALTER TABLE public.assistant_workout_plans ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.log_assistant_workout_plan(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k record; wid uuid; bid uuid; eid uuid; library_id uuid; exercise_name text; requestid text:=_payload->>'client_request_id'; result jsonb; block jsonb; exercise jsonb; prescription jsonb; bp int:=0; ep int; sn int; result_exercises jsonb:='[]';
BEGIN
 SELECT * INTO k FROM assistant_api_keys WHERE id=_key FOR UPDATE;
 IF NOT FOUND OR k.revoked_at IS NOT NULL OR k.client_id<>'1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid OR NOT ('workouts:plan'=ANY(k.scopes)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(k.client_id::text));
 IF requestid IS NOT NULL THEN
  SELECT response INTO result FROM assistant_workout_plans WHERE client_id=k.client_id AND request_id=requestid;
  IF FOUND THEN UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id; RETURN result || jsonb_build_object('replayed',true); END IF;
 END IF;
 IF length(trim(_payload->>'name')) NOT BETWEEN 1 AND 200 OR jsonb_array_length(_payload->'blocks') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid workout'; END IF;
 INSERT INTO client_workouts(coach_id,client_id,program_name,week,day,scheduled_date,title,instructions,status)
 VALUES(k.client_id,k.client_id,'Stan',1,extract(isodow FROM (_payload->>'date')::date),(_payload->>'date')::date,_payload->>'name',coalesce(_payload->>'instructions',''),'assigned') RETURNING id INTO wid;
 FOR block IN SELECT value FROM jsonb_array_elements(_payload->'blocks') LOOP
  INSERT INTO client_blocks(workout_id,position,label,kind) VALUES(wid,bp,block->>'label',block->>'kind') RETURNING id INTO bid;
  ep:=0;
  FOR exercise IN SELECT value FROM jsonb_array_elements(block->'exercises') LOOP
   SELECT id,name INTO library_id,exercise_name FROM exercises WHERE created_by=k.client_id AND lower(trim(name))=lower(trim(exercise->>'name')) ORDER BY id LIMIT 1;
   exercise_name:=coalesce(exercise_name,trim(exercise->>'name'));
   INSERT INTO client_exercises(block_id,position,exercise_id,name,notes) VALUES(bid,ep,library_id,exercise_name,coalesce(exercise->>'notes','')) RETURNING id INTO eid;
   prescription:=exercise->'prescription';
   IF (prescription->>'count')::int NOT BETWEEN 1 AND 20 OR NOT (coalesce((prescription->>'reps_min')::int,0) BETWEEN 1 AND 10000 OR coalesce((prescription->>'duration_sec')::int,0)>0) THEN RAISE EXCEPTION 'Invalid target'; END IF;
   FOR sn IN 1..(prescription->>'count')::int LOOP
    INSERT INTO client_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,duration_max_sec) VALUES(eid,sn,(prescription->>'reps_min')::int,(prescription->>'reps_max')::int,(prescription->>'duration_sec')::int,(prescription->>'duration_max_sec')::int);
   END LOOP;
   result_exercises:=result_exercises || jsonb_build_array(jsonb_build_object('name',exercise_name,'group',exercise->>'group','matched',library_id IS NOT NULL,'target',exercise->>'target','sets',(prescription->>'count')::int,'notes',coalesce(exercise->>'notes','')));
   ep:=ep+1;
  END LOOP;
  bp:=bp+1;
 END LOOP;
 result:=jsonb_build_object('ok',true,'replayed',false,'workout',jsonb_build_object('id',wid,'date',_payload->>'date','name',_payload->>'name','status','assigned','instructions',coalesce(_payload->>'instructions',''),'exercises',result_exercises));
 IF requestid IS NOT NULL THEN INSERT INTO assistant_workout_plans(client_id,request_id,workout_id,response) VALUES(k.client_id,requestid,wid,result); END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.log_assistant_workout_plan(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.log_assistant_workout_plan(uuid,jsonb) TO service_role;