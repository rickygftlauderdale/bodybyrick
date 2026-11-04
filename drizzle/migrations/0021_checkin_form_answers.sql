ALTER TABLE public.checkins ADD COLUMN answers jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.checkins ADD COLUMN video_path text;