CREATE OR REPLACE FUNCTION public.ensure_rick_self_training() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.id='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid AND public.has_role(NEW.id,'coach') THEN
  INSERT INTO public.user_roles(user_id,role) VALUES(NEW.id,'client') ON CONFLICT(user_id,role) DO NOTHING;
  INSERT INTO public.coach_clients(coach_id,client_id,checkin_interval_weeks,status) VALUES(NEW.id,NEW.id,1,'active') ON CONFLICT(client_id) DO NOTHING;
  INSERT INTO public.client_billing_exceptions(client_id,coach_id) VALUES(NEW.id,NEW.id) ON CONFLICT(client_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ensure_rick_self_training() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER rick_self_training_profile AFTER INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.ensure_rick_self_training();
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id='1fe3ff05-5438-40ba-a02b-fc96ced83984' AND role='coach') THEN
 INSERT INTO public.user_roles(user_id,role) VALUES('1fe3ff05-5438-40ba-a02b-fc96ced83984','client') ON CONFLICT(user_id,role) DO NOTHING;
 INSERT INTO public.coach_clients(coach_id,client_id,checkin_interval_weeks,status) VALUES('1fe3ff05-5438-40ba-a02b-fc96ced83984','1fe3ff05-5438-40ba-a02b-fc96ced83984',1,'active') ON CONFLICT(client_id) DO NOTHING;
 INSERT INTO public.client_billing_exceptions(client_id,coach_id) VALUES('1fe3ff05-5438-40ba-a02b-fc96ced83984','1fe3ff05-5438-40ba-a02b-fc96ced83984') ON CONFLICT(client_id) DO NOTHING;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.suppress_rick_self_notification() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.user_id='1fe3ff05-5438-40ba-a02b-fc96ced83984'::uuid AND EXISTS(SELECT 1 FROM public.coach_clients WHERE client_id=NEW.user_id AND coach_id=NEW.user_id)
 AND ((NEW.link='/coach/clients/'||NEW.user_id AND (NEW.title LIKE '% sent a nutrition check-in' OR NEW.title LIKE '% joined%' OR NEW.title LIKE '% wants to join'))
 OR (NEW.link LIKE '/coach/sessions/%' AND EXISTS(SELECT 1 FROM public.workout_sessions WHERE id::text=substring(NEW.link FROM length('/coach/sessions/')+1) AND client_id=NEW.user_id AND coach_id=NEW.user_id))
 OR NEW.title='You''re in! Coach Rick approved you') THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER suppress_rick_self_notification BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.suppress_rick_self_notification();