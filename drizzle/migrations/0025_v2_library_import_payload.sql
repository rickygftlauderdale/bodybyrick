CREATE TABLE public.bbr_template_import_payload(id text PRIMARY KEY, seed jsonb NOT NULL);
GRANT ALL ON public.bbr_template_import_payload TO service_role;
ALTER TABLE public.bbr_template_import_payload ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.bbr_template_import_payload IS 'Private exact owner-approved template import payload; no client or coach Data API access.';