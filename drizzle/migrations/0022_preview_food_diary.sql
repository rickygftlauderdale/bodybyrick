CREATE FUNCTION public.diary_can_read(_client uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT (auth.uid()=_client AND public.has_role(auth.uid(),'client') AND public.has_coaching_access() AND EXISTS(SELECT 1 FROM public.coach_clients WHERE client_id=_client AND status='active')) OR (auth.uid()='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid AND public.has_role(auth.uid(),'coach') AND EXISTS(SELECT 1 FROM public.coach_clients WHERE client_id=_client AND coach_id=auth.uid() AND status='active'))
$$;
REVOKE ALL ON FUNCTION public.diary_can_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.diary_can_read(uuid) TO authenticated,service_role;
CREATE TABLE public.food_diary_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),client_id uuid NOT NULL,diary_date date NOT NULL,meal text NOT NULL CHECK(meal IN ('breakfast','lunch','dinner','snacks')),food jsonb NOT NULL,amount numeric NOT NULL CHECK(amount>0 AND amount<=100000),unit text NOT NULL,calories numeric CHECK(calories>=0),protein numeric CHECK(protein>=0),carbs numeric CHECK(carbs>=0),fat numeric CHECK(fat>=0),created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,DELETE ON public.food_diary_entries TO authenticated;
GRANT ALL ON public.food_diary_entries TO service_role;
ALTER TABLE public.food_diary_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY diary_read ON public.food_diary_entries FOR SELECT TO authenticated USING(public.diary_can_read(client_id));
CREATE POLICY diary_insert ON public.food_diary_entries FOR INSERT TO authenticated WITH CHECK(client_id=auth.uid() AND public.diary_can_read(client_id));
CREATE POLICY diary_delete ON public.food_diary_entries FOR DELETE TO authenticated USING(client_id=auth.uid() AND public.diary_can_read(client_id));
CREATE INDEX food_diary_day ON public.food_diary_entries(client_id,diary_date);
CREATE TABLE public.food_diary_favorites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),client_id uuid NOT NULL,food jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,DELETE ON public.food_diary_favorites TO authenticated;
GRANT ALL ON public.food_diary_favorites TO service_role;
ALTER TABLE public.food_diary_favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY favorites_read ON public.food_diary_favorites FOR SELECT TO authenticated USING(client_id=auth.uid() AND public.diary_can_read(client_id));
CREATE POLICY favorites_insert ON public.food_diary_favorites FOR INSERT TO authenticated WITH CHECK(client_id=auth.uid() AND public.diary_can_read(client_id));
CREATE POLICY favorites_delete ON public.food_diary_favorites FOR DELETE TO authenticated USING(client_id=auth.uid() AND public.diary_can_read(client_id));
CREATE TABLE public.food_diary_targets(client_id uuid PRIMARY KEY,coach_id uuid NOT NULL,calories numeric CHECK(calories>0),protein numeric CHECK(protein>=0),carbs numeric CHECK(carbs>=0),fat numeric CHECK(fat>=0),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE ON public.food_diary_targets TO authenticated;
GRANT ALL ON public.food_diary_targets TO service_role;
ALTER TABLE public.food_diary_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY targets_read ON public.food_diary_targets FOR SELECT TO authenticated USING(public.diary_can_read(client_id));
CREATE POLICY targets_coach_insert ON public.food_diary_targets FOR INSERT TO authenticated WITH CHECK(coach_id=auth.uid() AND client_id<>auth.uid() AND public.diary_can_read(client_id));
CREATE POLICY targets_coach_update ON public.food_diary_targets FOR UPDATE TO authenticated USING(coach_id=auth.uid() AND client_id<>auth.uid() AND public.diary_can_read(client_id)) WITH CHECK(coach_id=auth.uid() AND client_id<>auth.uid() AND public.diary_can_read(client_id));
COMMENT ON TABLE public.food_diary_targets IS 'Optional explicit coach-assigned diary targets; no inferred targets or existing check-in changes.';