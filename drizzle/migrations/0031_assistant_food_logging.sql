CREATE TABLE public.assistant_food_logs(client_id uuid NOT NULL,request_id text NOT NULL CHECK(length(request_id) BETWEEN 1 AND 128),response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(client_id,request_id));
GRANT ALL ON public.assistant_food_logs TO service_role;
ALTER TABLE public.assistant_food_logs ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.log_assistant_food(_key uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE k record; requestid text:=_payload->>'client_request_id'; result jsonb; row jsonb; saved public.food_diary_entries; entries jsonb:='[]'; BEGIN
 SELECT * INTO k FROM assistant_api_keys WHERE id=_key FOR UPDATE;
 IF NOT FOUND OR k.revoked_at IS NOT NULL OR k.client_id<>'1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid OR NOT('diary:write'=ANY(k.scopes)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF requestid IS NOT NULL THEN SELECT response INTO result FROM assistant_food_logs WHERE client_id=k.client_id AND request_id=requestid; IF FOUND THEN UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id; RETURN result || jsonb_build_object('replayed',true); END IF; END IF;
 FOR row IN SELECT value FROM jsonb_array_elements(_payload->'rows') LOOP
 INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit,portion_quantity,portion_unit,portion_grams,calories,protein,carbs,fat)
 VALUES(k.client_id,(_payload->>'date')::date,_payload->>'meal',row->'food',(row->>'amount')::numeric,row->>'unit',(row->>'portion_quantity')::numeric,row->>'portion_unit',(row->>'portion_grams')::numeric,(row->>'calories')::numeric,(row->>'protein')::numeric,(row->>'carbs')::numeric,(row->>'fat')::numeric) RETURNING * INTO saved;
 entries:=entries || jsonb_build_array(jsonb_build_object('id',saved.id,'name',saved.food->>'name','source',saved.food->>'source','fdcId',saved.food->'id','amount',saved.amount,'unit',saved.unit,'portion_grams',saved.portion_grams,'calories',saved.calories,'protein',saved.protein,'carbs',saved.carbs,'fat',saved.fat));
 END LOOP;
 result:=jsonb_build_object('ok',true,'replayed',false,'date',_payload->>'date','meal',_payload->>'meal','entries',entries,'unresolved',_payload->'unresolved','totals',_payload->'totals');
 IF requestid IS NOT NULL THEN INSERT INTO assistant_food_logs(client_id,request_id,response) VALUES(k.client_id,requestid,result); END IF;
 UPDATE assistant_api_keys SET last_used_at=now() WHERE id=k.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.log_assistant_food(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.log_assistant_food(uuid,jsonb) TO service_role;