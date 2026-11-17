CREATE OR REPLACE FUNCTION public.read_assistant_workout_templates(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k record; t jsonb; result jsonb;
BEGIN
 SELECT * INTO k FROM assistant_api_keys WHERE id=_key;
 IF NOT FOUND OR k.revoked_at IS NOT NULL OR k.client_id<>'1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid OR NOT (CASE WHEN coalesce((_payload->>'for_plan')::boolean,false) THEN 'workouts:plan' ELSE 'workouts:read' END=ANY(k.scopes)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF _payload->>'id' IS NOT NULL THEN
  t:=assistant_template_json((_payload->>'id')::uuid);
  IF t IS NULL THEN RETURN jsonb_build_object('error','Template not found','status',404); END IF;
  result:=jsonb_build_object('ok',true,'template',t);
 ELSE
  SELECT jsonb_build_object('templates',coalesce(jsonb_agg(items.t-'exercises'-'instructions' ORDER BY items.t->>'created_at' DESC,items.t->>'id'),'[]'::jsonb)) INTO result FROM (SELECT assistant_template_json(w.id) t FROM program_workouts w JOIN programs p ON p.id=w.program_id WHERE p.coach_id=k.client_id AND p.assistant_library) items;
 END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.save_assistant_workout_template(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
  IF (SELECT count(*) FROM client_exercises ce JOIN client_blocks cb ON cb.id=ce.block_id WHERE cb.workout_id=source.id) NOT BETWEEN 1 AND 40 THEN RETURN jsonb_build_object('error','Invalid source workout','status',400);END IF;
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