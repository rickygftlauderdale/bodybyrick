CREATE FUNCTION public.list_assignable_workouts()
RETURNS TABLE(id uuid, program_name text, week integer, day integer, title text, saved boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT w.id,p.name,w.week,w.day,w.title,p.assistant_library
 FROM public.program_workouts w JOIN public.programs p ON p.id=w.program_id
 WHERE p.coach_id=auth.uid() AND public.has_role(auth.uid(),'coach')
 AND ((p.archived_at IS NULL AND NOT p.assistant_library) OR p.assistant_library)
 ORDER BY p.assistant_library,p.name,w.week,w.day,w.title,w.id
$$;
REVOKE ALL ON FUNCTION public.list_assignable_workouts() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.list_assignable_workouts() TO authenticated;