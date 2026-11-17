CREATE TABLE public.assistant_api_keys(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),client_id uuid NOT NULL CHECK(client_id='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid),key_hash text NOT NULL UNIQUE CHECK(key_hash ~ '^[a-f0-9]{64}$'),last_four text NOT NULL,label text NOT NULL DEFAULT 'Self Care Stan',scopes text[] NOT NULL DEFAULT ARRAY['diary:write','diary:read','workouts:read','workouts:plan'] CHECK(scopes <@ ARRAY['diary:write','diary:read','workouts:read','workouts:plan']::text[]),created_at timestamptz NOT NULL DEFAULT now(),last_used_at timestamptz,revoked_at timestamptz,window_started_at timestamptz NOT NULL DEFAULT now(),request_count integer NOT NULL DEFAULT 0);
GRANT SELECT,INSERT,UPDATE ON public.assistant_api_keys TO authenticated;
GRANT ALL ON public.assistant_api_keys TO service_role;
ALTER TABLE public.assistant_api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY rick_keys ON public.assistant_api_keys FOR ALL TO authenticated USING(auth.uid()='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid AND client_id=auth.uid() AND public.has_role(auth.uid(),'coach')) WITH CHECK(auth.uid()='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid AND client_id=auth.uid() AND public.has_role(auth.uid(),'coach'));
CREATE FUNCTION public.consume_assistant_request(_key uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE accepted uuid; BEGIN
 UPDATE public.assistant_api_keys SET request_count=CASE WHEN window_started_at<=now()-interval '10 minutes' THEN 1 ELSE request_count+1 END,window_started_at=CASE WHEN window_started_at<=now()-interval '10 minutes' THEN now() ELSE window_started_at END WHERE id=_key AND revoked_at IS NULL AND (window_started_at<=now()-interval '10 minutes' OR request_count<60) RETURNING id INTO accepted;
 RETURN accepted IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.consume_assistant_request(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_assistant_request(uuid) TO service_role;