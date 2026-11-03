DROP POLICY "eligible clients read exercise videos" ON storage.objects;
CREATE POLICY "eligible clients read exercise videos" ON storage.objects FOR SELECT TO authenticated USING (
  (bucket_id = 'exercise-videos' AND EXISTS (
    SELECT 1 FROM public.exercises e
    WHERE e.video_path = storage.objects.name
      AND public.can_read_exercise_owner(e.created_by)
  ))
  OR (bucket_id = 'exercise-videos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.has_role(auth.uid(), 'coach'))
);