ALTER TABLE public.profiles ADD COLUMN unit text NOT NULL DEFAULT 'lb' CONSTRAINT profiles_unit_valid CHECK (unit IN ('lb', 'kg'));
CREATE TABLE public.exercises (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
 instructions text NOT NULL DEFAULT '',
 cues text NOT NULL DEFAULT '',
 tracking_type text NOT NULL DEFAULT 'reps_weight' CHECK (tracking_type IN ('reps_weight','time','reps')),
 video_url text,
 video_path text,
 last_used_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT exercise_one_video CHECK (video_url IS NULL OR video_path IS NULL),
 CONSTRAINT exercise_video_owner CHECK (video_path IS NULL OR split_part(video_path, '/', 1) = created_by::text),
 CONSTRAINT exercise_video_host CHECK (video_url IS NULL OR video_url ~ '^https://(www\.)?(youtube\.com/watch\?|youtu\.be/|vimeo\.com/|player\.vimeo\.com/video/)')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exercises TO authenticated;
GRANT ALL ON public.exercises TO service_role;
ALTER TABLE public.exercises ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.can_read_exercise_owner(_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.uid() = _owner AND public.has_role(auth.uid(), 'coach')) OR EXISTS (
 SELECT 1 FROM public.coach_clients c WHERE c.coach_id = _owner AND c.client_id = auth.uid() AND (c.status = 'active' OR (c.status = 'leaving' AND c.ends_at > now())) AND public.has_role(c.coach_id, 'coach'));
$$;
REVOKE ALL ON FUNCTION public.can_read_exercise_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_exercise_owner(uuid) TO authenticated, service_role;
CREATE POLICY "library readable by owner and eligible clients" ON public.exercises FOR SELECT TO authenticated USING (public.can_read_exercise_owner(created_by));
CREATE POLICY "coach creates own exercise" ON public.exercises FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND public.has_role(auth.uid(), 'coach'));
CREATE POLICY "coach updates own exercise" ON public.exercises FOR UPDATE TO authenticated USING (created_by = auth.uid() AND public.has_role(auth.uid(), 'coach')) WITH CHECK (created_by = auth.uid() AND public.has_role(auth.uid(), 'coach'));
CREATE POLICY "coach deletes own exercise" ON public.exercises FOR DELETE TO authenticated USING (created_by = auth.uid() AND public.has_role(auth.uid(), 'coach'));
CREATE INDEX exercises_owner_recent ON public.exercises(created_by, last_used_at DESC, created_at DESC);
CREATE TABLE public.exercise_alternates (
 exercise_id uuid NOT NULL REFERENCES public.exercises(id) ON DELETE CASCADE,
 alternate_id uuid NOT NULL REFERENCES public.exercises(id) ON DELETE CASCADE,
 PRIMARY KEY (exercise_id, alternate_id), CHECK (exercise_id <> alternate_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exercise_alternates TO authenticated;
GRANT ALL ON public.exercise_alternates TO service_role;
ALTER TABLE public.exercise_alternates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read eligible alternates" ON public.exercise_alternates FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.exercises e WHERE e.id = exercise_id) AND EXISTS (SELECT 1 FROM public.exercises e WHERE e.id = alternate_id));
CREATE POLICY "coach manages own alternates" ON public.exercise_alternates FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.exercises e WHERE e.id = exercise_id AND e.created_by = auth.uid() AND public.has_role(auth.uid(), 'coach'))) WITH CHECK (EXISTS (SELECT 1 FROM public.exercises e WHERE e.id = exercise_id AND e.created_by = auth.uid() AND public.has_role(auth.uid(), 'coach')) AND EXISTS (SELECT 1 FROM public.exercises e WHERE e.id = alternate_id AND e.created_by = auth.uid()));
CREATE FUNCTION public.save_exercise_alternates(_exercise uuid, _alternates uuid[]) RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.exercises WHERE id = _exercise AND created_by = auth.uid()) OR NOT public.has_role(auth.uid(), 'coach') THEN RAISE EXCEPTION 'Only Coach Rick can edit exercises.'; END IF;
 DELETE FROM public.exercise_alternates WHERE exercise_id = _exercise;
 INSERT INTO public.exercise_alternates(exercise_id, alternate_id) SELECT _exercise, a FROM (SELECT DISTINCT unnest(_alternates) a) s;
END; $$;
REVOKE ALL ON FUNCTION public.save_exercise_alternates(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_exercise_alternates(uuid, uuid[]) TO authenticated;
CREATE POLICY "coach uploads own exercise videos" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'exercise-videos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.has_role(auth.uid(), 'coach') AND lower(metadata->>'mimetype') IN ('video/mp4','video/webm','video/quicktime','video/ogg','video/x-m4v'));
CREATE POLICY "eligible clients read exercise videos" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'exercise-videos' AND EXISTS (SELECT 1 FROM public.exercises e WHERE e.video_path = name AND public.can_read_exercise_owner(e.created_by)) OR (bucket_id = 'exercise-videos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.has_role(auth.uid(), 'coach')));
CREATE POLICY "coach replaces own exercise videos" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'exercise-videos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.has_role(auth.uid(), 'coach')) WITH CHECK (bucket_id = 'exercise-videos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.has_role(auth.uid(), 'coach') AND lower(metadata->>'mimetype') IN ('video/mp4','video/webm','video/quicktime','video/ogg','video/x-m4v'));
CREATE POLICY "coach deletes own exercise videos" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'exercise-videos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.has_role(auth.uid(), 'coach'));