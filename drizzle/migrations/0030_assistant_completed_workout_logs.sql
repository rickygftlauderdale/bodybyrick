ALTER TABLE public.assistant_api_keys DROP CONSTRAINT assistant_api_keys_scopes_check;
ALTER TABLE public.assistant_api_keys ADD CONSTRAINT assistant_api_keys_scopes_check CHECK(scopes <@ ARRAY['diary:write','diary:read','workouts:read','workouts:plan','workouts:log']::text[]);
CREATE TABLE public.assistant_workout_logs(client_id uuid NOT NULL,request_id text NOT NULL CHECK(length(request_id) BETWEEN 1 AND 128),session_id uuid NOT NULL REFERENCES public.workout_sessions(id) ON DELETE CASCADE,response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(client_id,request_id));
GRANT ALL ON public.assistant_workout_logs TO service_role;
ALTER TABLE public.assistant_workout_logs ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.log_assistant_workout(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE k record; sid uuid; requestid text:=_payload->>'client_request_id'; result jsonb; exercise jsonb; s jsonb; exercise_name text; matched boolean; position int:=0; setnum int; result_exercises jsonb:='[]'; result_sets jsonb; BEGIN
 SELECT * INTO k FROM assistant_api_keys WHERE id=_key FOR UPDATE;
 IF NOT FOUND OR k.revoked_at IS NOT NULL OR k.client_id<>'1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid OR NOT ('workouts:log'=ANY(k.scopes)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF requestid IS NOT NULL THEN SELECT response INTO result FROM assistant_workout_logs WHERE client_id=k.client_id AND request_id=requestid; IF FOUND THEN UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id; RETURN result || jsonb_build_object('replayed',true); END IF; END IF;
 INSERT INTO workout_sessions(client_id,name,session_date,status,submitted_at,client_comment) VALUES(k.client_id,_payload->>'name',(_payload->>'date')::date,'submitted',now(),coalesce(_payload->>'notes','')) RETURNING id INTO sid;
 FOR exercise IN SELECT value FROM jsonb_array_elements(_payload->'exercises') LOOP
  SELECT name INTO exercise_name FROM exercises WHERE lower(trim(name))=lower(trim(exercise->>'name')) AND created_by=k.client_id ORDER BY id LIMIT 1;
  matched:=FOUND; exercise_name:=coalesce(exercise_name,trim(exercise->>'name')); result_sets:='[]';setnum:=0;
  FOR s IN SELECT value FROM jsonb_array_elements(exercise->'sets') LOOP
   setnum:=setnum+1;
   INSERT INTO session_sets(session_id,exercise_position,exercise_name,set_number,reps,weight,comment) VALUES(sid,position,exercise_name,setnum,(s->>'reps')::int,(s->>'weight_kg')::numeric,'');
   result_sets:=result_sets || jsonb_build_array(jsonb_build_object('set_number',setnum,'reps',(s->>'reps')::int,'weight',(s->>'weight_lb')::numeric,'weight_unit','lb'));
  END LOOP;
  result_exercises:=result_exercises || jsonb_build_array(jsonb_build_object('name',exercise_name,'matched',matched,'sets',result_sets));position:=position+1;
 END LOOP;
 result:=jsonb_build_object('ok',true,'replayed',false,'session',jsonb_build_object('id',sid,'date',_payload->>'date','name',_payload->>'name','status','submitted','notes',coalesce(_payload->>'notes',''),'exercises',result_exercises));
 IF requestid IS NOT NULL THEN INSERT INTO assistant_workout_logs(client_id,request_id,session_id,response) VALUES(k.client_id,requestid,sid,result); END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.log_assistant_workout(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.log_assistant_workout(uuid,jsonb) TO service_role;