ALTER TABLE public.programs ADD COLUMN IF NOT EXISTS archived_at timestamptz;
COMMENT ON COLUMN public.programs.archived_at IS 'Soft archive: program trees and historical source links are preserved.';

CREATE OR REPLACE FUNCTION public.seed_bodybyrick_program(p_coach uuid, p jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE pid uuid := (p->>'id')::uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM profiles pr JOIN user_roles r ON r.user_id=pr.id WHERE pr.id=p_coach AND lower(pr.email)='rickygftlauderdale@gmail.com' AND r.role::text='coach') THEN RAISE EXCEPTION 'Only Coach Rick can restore templates.'; END IF;
 IF pid IS NULL OR pid NOT IN ('999f63ba-930b-50db-91ff-cb02f3912f3d'::uuid,'1650e8f7-a192-50a3-8ce2-95980cecbacd'::uuid,'9e0bc267-754c-5c7e-9a2e-f53c3c7a797b'::uuid,'9282233c-0a47-53bd-a24e-a4a02b836de6'::uuid,'6a380e04-4c47-5e8d-8312-ded3eabd3819'::uuid,'240b04cf-eaaf-5b1a-be93-bc7330ba6a55'::uuid) THEN RAISE EXCEPTION 'Only the v2 starter library can be restored.'; END IF;
 IF EXISTS(SELECT 1 FROM programs WHERE id=pid AND coach_id<>p_coach) THEN RAISE EXCEPTION 'Program owner mismatch.'; END IF;
 IF EXISTS(SELECT 1 FROM programs WHERE id=pid) THEN RETURN false; END IF;
 INSERT INTO programs(id,coach_id,name,description) VALUES(pid,p_coach,p->>'name',coalesce(p->>'d',''));
 INSERT INTO program_workouts(id,program_id,week,day,title,instructions) SELECT (w->>'id')::uuid,pid,(w->>'wk')::int,(w->>'dy')::int,coalesce(w->>'t',''),coalesce(w->>'i','') FROM jsonb_array_elements(p->'w') w;
 INSERT INTO program_blocks(id,workout_id,position,label,section_type,kind) SELECT (b->>'id')::uuid,(w->>'id')::uuid,(b->>'p')::int,b->>'l',b->>'s',b->>'k' FROM jsonb_array_elements(p->'w') w,jsonb_array_elements(w->'b') b;
 INSERT INTO program_exercises(id,block_id,position,exercise_id,name,notes) SELECT (e->>'id')::uuid,(b->>'id')::uuid,(e->>'p')::int,(SELECT x.id FROM exercises x WHERE x.created_by=p_coach AND lower(trim(x.name))=lower(trim(e->>'n')) ORDER BY x.created_at,x.id LIMIT 1),e->>'n',coalesce(e->>'no','') FROM jsonb_array_elements(p->'w') w,jsonb_array_elements(w->'b') b,jsonb_array_elements(b->'e') e;
 INSERT INTO program_sets(id,exercise_row_id,set_number,reps_min,reps_max,rir,rir_max,rest_sec,rest_max_sec,per_side,duration_sec,duration_max_sec,note)
 SELECT (s->>'id')::uuid,(e->>'id')::uuid,(s->>'n')::int,(s->>'a')::int,(s->>'z')::int,(s->>'i')::numeric,(s->>'im')::numeric,(s->>'rs')::int,(s->>'rm')::int,s->>'ps',(s->>'u')::int,(s->>'um')::int,coalesce(s->>'o','') FROM jsonb_array_elements(p->'w') w,jsonb_array_elements(w->'b') b,jsonb_array_elements(b->'e') e,jsonb_array_elements(e->'s') s;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.seed_bodybyrick_program(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.seed_bodybyrick_program(uuid,jsonb) TO service_role;

CREATE FUNCTION public.restore_bodybyrick_v2(p_coach uuid,p_seed jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE p jsonb; added int:=0; exercises_added int; archived int; ids uuid[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM profiles pr JOIN user_roles r ON r.user_id=pr.id WHERE pr.id=p_coach AND lower(pr.email)='rickygftlauderdale@gmail.com' AND r.role::text='coach') THEN RAISE EXCEPTION 'Only Coach Rick can restore templates.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('bodybyrick-v2-library'));
 IF p_seed->>'version' IS DISTINCT FROM 'bbr-templates-v2' OR jsonb_array_length(p_seed->'programs')<>6 OR (SELECT count(*) FROM jsonb_array_elements(p_seed->'programs') a,jsonb_array_elements(a->'w') w)<>84 THEN RAISE EXCEPTION 'Invalid v2 library counts.'; END IF;
 SELECT array_agg((x->>'id')::uuid) INTO ids FROM jsonb_array_elements(p_seed->'programs') x;
 UPDATE programs SET archived_at=now() WHERE coach_id=p_coach AND archived_at IS NULL AND NOT(id=ANY(ids)); GET DIAGNOSTICS archived=ROW_COUNT;
 INSERT INTO exercises(created_by,name,tracking_type) SELECT p_coach,n,'reps_weight' FROM (SELECT DISTINCT ON(lower(trim(value))) value AS n FROM jsonb_array_elements_text(p_seed->'library_new_exercises') ORDER BY lower(trim(value))) names WHERE NOT EXISTS(SELECT 1 FROM exercises e WHERE e.created_by=p_coach AND lower(trim(e.name))=lower(trim(n)));
 GET DIAGNOSTICS exercises_added=ROW_COUNT;
 FOR p IN SELECT value FROM jsonb_array_elements(p_seed->'programs') LOOP IF seed_bodybyrick_program(p_coach,p) THEN added:=added+1; END IF; END LOOP;
 RETURN jsonb_build_object('exercisesAdded',exercises_added,'programsAdded',added,'programsArchived',archived);
END $fn$;
REVOKE ALL ON FUNCTION public.restore_bodybyrick_v2(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.restore_bodybyrick_v2(uuid,jsonb) TO service_role;

CREATE FUNCTION public.remap_bodybyrick_v2(p_coach uuid,p_plan jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE m jsonb; cid uuid; pid uuid; new_ids uuid[]; results jsonb:='[]'; previous_sub text; expected int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM profiles pr JOIN user_roles r ON r.user_id=pr.id WHERE pr.id=p_coach AND lower(pr.email)='rickygftlauderdale@gmail.com' AND r.role::text='coach') THEN RAISE EXCEPTION 'Only Coach Rick can remap templates.'; END IF;
 IF p_plan->>'anchor_monday' IS DISTINCT FROM '2026-11-09' OR jsonb_array_length(p_plan->'clients')<>5 THEN RAISE EXCEPTION 'Invalid approved remap plan.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('bodybyrick-v2-library'));
 LOCK TABLE client_workouts,client_blocks,client_exercises,client_sets,workout_sessions,session_sets IN SHARE ROW EXCLUSIVE MODE;
 FOR m IN SELECT value FROM jsonb_array_elements(p_plan->'clients') LOOP
 cid:=(m->>'client_id')::uuid;
 IF NOT ((cid IN ('3fa9a419-2ae6-401c-a239-0910bc87c0d9'::uuid,'ebdc5f0b-226f-43f6-8a5c-40a149778b3b'::uuid,'faa70fbc-42d8-413c-82a4-a6c5313fcb66'::uuid,'e5365960-665a-4285-a5fd-1ff8f67602a1'::uuid) AND m->>'to'='Beginner Lose Fat') OR (cid='95116339-d6e2-43ef-9383-b563858fffe8'::uuid AND m->>'to'='Intermediate Lose Fat')) THEN RAISE EXCEPTION 'Unapproved client mapping.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=cid) OR NOT EXISTS(SELECT 1 FROM client_workouts WHERE client_id=cid AND coach_id=p_coach) OR EXISTS(SELECT 1 FROM coach_clients WHERE client_id=cid AND coach_id<>p_coach) THEN RAISE EXCEPTION 'Client owner mismatch.'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT x->>'client_id') FROM jsonb_array_elements(p_plan->'clients') x)<>5 THEN RAISE EXCEPTION 'Duplicate client mapping.'; END IF;
 INSERT INTO coach_clients(coach_id,client_id,status) VALUES(p_coach,'e5365960-665a-4285-a5fd-1ff8f67602a1','active'),(p_coach,'95116339-d6e2-43ef-9383-b563858fffe8','active') ON CONFLICT(client_id) DO UPDATE SET status='active' WHERE coach_clients.coach_id=EXCLUDED.coach_id;
 previous_sub:=current_setting('request.jwt.claim.sub',true);
 PERFORM set_config('request.jwt.claim.sub',p_coach::text,true);
 FOR m IN SELECT value FROM jsonb_array_elements(p_plan->'clients') LOOP
 cid:=(m->>'client_id')::uuid;
 SELECT id INTO pid FROM programs WHERE coach_id=p_coach AND archived_at IS NULL AND id=CASE WHEN m->>'to'='Beginner Lose Fat' THEN '1650e8f7-a192-50a3-8ce2-95980cecbacd'::uuid ELSE '6a380e04-4c47-5e8d-8312-ded3eabd3819'::uuid END;
 IF pid IS NULL THEN RAISE EXCEPTION 'V2 target program unavailable.'; END IF;
 DELETE FROM client_workouts w WHERE w.coach_id=p_coach AND w.client_id=cid AND w.scheduled_date>CURRENT_DATE
 AND NOT EXISTS(SELECT 1 FROM workout_sessions s WHERE s.client_workout_id=w.id OR (w.legacy_assignment_id IS NOT NULL AND s.assignment_id=w.legacy_assignment_id))
 AND NOT EXISTS(SELECT 1 FROM client_blocks b JOIN client_exercises e ON e.block_id=b.id JOIN client_sets cs ON cs.exercise_row_id=e.id JOIN session_sets ss ON ss.client_set_id=cs.id WHERE b.workout_id=w.id);
 SELECT array_agg(a) INTO new_ids FROM assign_program(pid,cid,'2026-11-09'::date) a;
 DELETE FROM client_workouts w WHERE w.id=ANY(new_ids) AND w.scheduled_date<=CURRENT_DATE AND NOT EXISTS(SELECT 1 FROM workout_sessions s WHERE s.client_workout_id=w.id);
 SELECT count(*) INTO expected FROM program_workouts WHERE program_id=pid AND '2026-11-09'::date+((week-1)*7+day-1)>CURRENT_DATE;
 IF expected=0 OR (SELECT count(*) FROM client_workouts WHERE id=ANY(new_ids))<>expected THEN RAISE EXCEPTION 'Future remap count mismatch; transaction rolled back.'; END IF;
 results:=results||jsonb_build_array(jsonb_build_object('client',cid,'futureAssigned',expected));
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',coalesce(previous_sub,''),true);
 RETURN results;
END $fn$;
REVOKE ALL ON FUNCTION public.remap_bodybyrick_v2(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.remap_bodybyrick_v2(uuid,jsonb) TO service_role;