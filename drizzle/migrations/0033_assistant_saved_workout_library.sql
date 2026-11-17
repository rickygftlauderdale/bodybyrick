ALTER TABLE public.programs ADD COLUMN assistant_library boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX one_assistant_library ON public.programs(coach_id) WHERE assistant_library;
CREATE POLICY hide_assistant_library ON public.programs AS RESTRICTIVE FOR ALL TO authenticated USING(NOT assistant_library) WITH CHECK(NOT assistant_library);
ALTER TABLE public.program_workouts ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.program_exercises ADD COLUMN assistant_group text;
ALTER TABLE public.program_exercises ADD COLUMN assistant_target text;
CREATE TABLE public.assistant_template_receipts(client_id uuid NOT NULL,request_id text NOT NULL CHECK(length(request_id) BETWEEN 1 AND 128),response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(client_id,request_id));
GRANT ALL ON public.assistant_template_receipts TO service_role;
ALTER TABLE public.assistant_template_receipts ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.assistant_template_json(_id uuid) RETURNS jsonb LANGUAGE sql SET search_path=public AS $$
 SELECT jsonb_build_object('id',w.id,'name',w.title,'instructions',w.instructions,'created_at',w.created_at,'exercise_count',count(e.id),'exercises',coalesce(jsonb_agg(jsonb_build_object('name',e.name,'notes',e.notes,'group',coalesce(e.assistant_group,b.label||CASE WHEN b.kind='straight' THEN '' ELSE (e.position+1)::text END),'target',coalesce(e.assistant_target,s.n::text||' x '||CASE WHEN s.duration_sec IS NOT NULL THEN s.duration_sec::text||'s' ELSE s.reps_min::text||CASE WHEN s.reps_max<>s.reps_min THEN '-'||s.reps_max::text ELSE '' END END)) ORDER BY b.position,e.position) FILTER(WHERE e.id IS NOT NULL),'[]'::jsonb))
 FROM program_workouts w JOIN programs p ON p.id=w.program_id LEFT JOIN program_blocks b ON b.workout_id=w.id LEFT JOIN program_exercises e ON e.block_id=b.id LEFT JOIN LATERAL (SELECT count(*) n,min(reps_min) reps_min,min(reps_max) reps_max,min(duration_sec) duration_sec FROM program_sets WHERE exercise_row_id=e.id) s ON true
 WHERE w.id=_id AND p.assistant_library AND p.coach_id='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid GROUP BY w.id;
$$;
CREATE FUNCTION public.read_assistant_workout_templates(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k record; t jsonb; result jsonb;
BEGIN
 SELECT * INTO k FROM assistant_api_keys WHERE id=_key;
 IF NOT FOUND OR k.revoked_at IS NOT NULL OR k.client_id<>'1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid OR NOT (CASE WHEN coalesce((_payload->>'for_plan')::boolean,false) THEN 'workouts:plan' ELSE 'workouts:read' END=ANY(k.scopes)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF _payload->>'id' IS NOT NULL THEN
  t:=assistant_template_json((_payload->>'id')::uuid);
  IF t IS NULL THEN RETURN jsonb_build_object('error','Template not found','status',404); END IF;
  result:=jsonb_build_object('ok',true,'template',t);
 ELSE
  SELECT jsonb_build_object('templates',coalesce(jsonb_agg(t-'exercises'-'instructions' ORDER BY t->>'created_at' DESC,t->>'id'),'[]'::jsonb)) INTO result FROM (SELECT assistant_template_json(w.id) t FROM program_workouts w JOIN programs p ON p.id=w.program_id WHERE p.coach_id=k.client_id AND p.assistant_library) items;
 END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
CREATE FUNCTION public.save_assistant_workout_template(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k record; pid uuid; wid uuid; bid uuid; eid uuid; library_id uuid; source client_workouts%ROWTYPE; b record; e record; block jsonb; exercise jsonb; prescription jsonb; bp int:=0; ep int; sn int; result jsonb; rid text:=_payload->>'client_request_id';
BEGIN
 SELECT * INTO k FROM assistant_api_keys WHERE id=_key FOR UPDATE;
 IF NOT FOUND OR k.revoked_at IS NOT NULL OR k.client_id<>'1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid OR NOT ('workouts:plan'=ANY(k.scopes)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(k.client_id::text));
 IF rid IS NOT NULL THEN SELECT response INTO result FROM assistant_template_receipts WHERE client_id=k.client_id AND request_id=rid;IF FOUND THEN RETURN result||jsonb_build_object('replayed',true);END IF;END IF;
 IF coalesce(length(trim(_payload->>'name')),0) NOT BETWEEN 1 AND 200 OR length(coalesce(_payload->>'instructions',''))>10000 THEN RAISE EXCEPTION 'Invalid template'; END IF;
 IF _payload->>'from_workout_id' IS NOT NULL THEN
  SELECT * INTO source FROM client_workouts WHERE id=(_payload->>'from_workout_id')::uuid AND client_id=k.client_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Workout not found','status',404); END IF;
  IF (SELECT count(*) FROM client_exercises e JOIN client_blocks b ON b.id=e.block_id WHERE b.workout_id=source.id) NOT BETWEEN 1 AND 40 THEN RETURN jsonb_build_object('error','Invalid source workout','status',400);END IF;
 ELSE
  IF jsonb_typeof(_payload->'blocks') IS DISTINCT FROM 'array' OR jsonb_array_length(_payload->'blocks') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid template'; END IF;
 END IF;
 SELECT id INTO pid FROM programs WHERE coach_id=k.client_id AND assistant_library;
 IF pid IS NULL THEN INSERT INTO programs(coach_id,name,description,archived_at,assistant_library) VALUES(k.client_id,'Stan saved workouts','Internal assistant library; not assignable',now(),true) RETURNING id INTO pid;END IF;
 INSERT INTO program_workouts(program_id,week,day,title,instructions) SELECT pid,coalesce(max(week),0)+1,1,_payload->>'name',coalesce(_payload->>'instructions',source.instructions,'') FROM program_workouts WHERE program_id=pid RETURNING id INTO wid;
 IF source.id IS NOT NULL THEN
  FOR b IN SELECT * FROM client_blocks WHERE workout_id=source.id ORDER BY position LOOP
   INSERT INTO program_blocks(workout_id,position,label,kind,section_type) VALUES(wid,b.position,b.label,b.kind,b.section_type) RETURNING id INTO bid;
   FOR e IN SELECT * FROM client_exercises WHERE block_id=b.id ORDER BY position LOOP
    SELECT id INTO library_id FROM exercises WHERE id=e.exercise_id AND created_by=k.client_id;
    INSERT INTO program_exercises(block_id,position,exercise_id,name,notes) VALUES(bid,e.position,library_id,e.name,e.notes) RETURNING id INTO eid;
    INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rir,pct_1rm,note) SELECT eid,set_number,reps_min,reps_max,duration_sec,duration_max_sec,target_weight_kg,rpe,rir,pct_1rm,note FROM client_sets WHERE exercise_row_id=e.id;
   END LOOP;
  END LOOP;
 ELSE
  FOR block IN SELECT value FROM jsonb_array_elements(_payload->'blocks') LOOP
   INSERT INTO program_blocks(workout_id,position,label,kind) VALUES(wid,bp,block->>'label',block->>'kind') RETURNING id INTO bid;
   ep:=0;
   FOR exercise IN SELECT value FROM jsonb_array_elements(block->'exercises') LOOP
    SELECT id INTO library_id FROM exercises WHERE created_by=k.client_id AND lower(trim(name))=lower(trim(exercise->>'name')) ORDER BY id LIMIT 1;
    INSERT INTO program_exercises(block_id,position,exercise_id,name,notes,assistant_group,assistant_target) VALUES(bid,ep,library_id,trim(exercise->>'name'),coalesce(exercise->>'notes',''),exercise->>'group',exercise->>'target') RETURNING id INTO eid;
    prescription:=exercise->'prescription';
    IF (prescription->>'count')::int NOT BETWEEN 1 AND 20 OR NOT (coalesce((prescription->>'reps_min')::int,0) BETWEEN 1 AND 10000 OR coalesce((prescription->>'duration_sec')::int,0)>0) THEN RAISE EXCEPTION 'Invalid target'; END IF;
    FOR sn IN 1..(prescription->>'count')::int LOOP
     INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,duration_sec,duration_max_sec) VALUES(eid,sn,(prescription->>'reps_min')::int,(prescription->>'reps_max')::int,(prescription->>'duration_sec')::int,(prescription->>'duration_max_sec')::int);
    END LOOP;
    ep:=ep+1;
   END LOOP;
   bp:=bp+1;
  END LOOP;
 END IF;
 result:=jsonb_build_object('ok',true,'template',assistant_template_json(wid));
 IF rid IS NOT NULL THEN INSERT INTO assistant_template_receipts(client_id,request_id,response) VALUES(k.client_id,rid,result);END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.assistant_template_json(uuid),public.read_assistant_workout_templates(uuid,jsonb),public.save_assistant_workout_template(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.assistant_template_json(uuid),public.read_assistant_workout_templates(uuid,jsonb),public.save_assistant_workout_template(uuid,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.log_assistant_workout_plan(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 IF coalesce((_payload->>'save_as_template')::boolean,false) THEN
  result:=result || jsonb_build_object('template_id',(save_assistant_workout_template(_key,jsonb_build_object('name',coalesce(_payload->>'save_as_template_name',_payload->>'name'),'instructions',coalesce(_payload->>'instructions',''),'blocks',_payload->'blocks'))->'template'->>'id'));
 END IF;
 IF requestid IS NOT NULL THEN INSERT INTO assistant_workout_plans(client_id,request_id,workout_id,response) VALUES(k.client_id,requestid,wid,result); END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.log_assistant_workout_plan(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.log_assistant_workout_plan(uuid,jsonb) TO service_role;