CREATE TABLE public.community_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 80),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
  photo_path text,
  is_verified_checkin boolean NOT NULL DEFAULT false,
  is_official boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_posts_has_content CHECK (char_length(trim(body)) > 0 OR photo_path IS NOT NULL)
);

CREATE INDEX community_posts_created_at_idx ON public.community_posts (created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.community_posts TO authenticated;
GRANT ALL ON public.community_posts TO service_role;

ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read community posts"
  ON public.community_posts FOR SELECT TO authenticated
  USING (public.has_coaching_access());

CREATE POLICY "members create own community posts"
  ON public.community_posts FOR INSERT TO authenticated
  WITH CHECK (
    public.has_coaching_access()
    AND author_id = auth.uid()
    AND (NOT is_official OR public.has_role(auth.uid(), 'coach'))
  );

CREATE POLICY "members or coach delete community posts"
  ON public.community_posts FOR DELETE TO authenticated
  USING (
    public.has_coaching_access()
    AND (author_id = auth.uid() OR public.has_role(auth.uid(), 'coach'))
  );

CREATE TABLE public.community_post_likes (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE INDEX community_post_likes_user_idx ON public.community_post_likes (user_id);

GRANT SELECT, INSERT, DELETE ON public.community_post_likes TO authenticated;
GRANT ALL ON public.community_post_likes TO service_role;

ALTER TABLE public.community_post_likes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read community likes"
  ON public.community_post_likes FOR SELECT TO authenticated
  USING (public.has_coaching_access());

CREATE POLICY "members add own community likes"
  ON public.community_post_likes FOR INSERT TO authenticated
  WITH CHECK (public.has_coaching_access() AND user_id = auth.uid());

CREATE POLICY "members remove own community likes"
  ON public.community_post_likes FOR DELETE TO authenticated
  USING (public.has_coaching_access() AND user_id = auth.uid());

CREATE TABLE public.community_post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX community_post_comments_post_created_idx ON public.community_post_comments (post_id, created_at ASC);

GRANT SELECT, INSERT, DELETE ON public.community_post_comments TO authenticated;
GRANT ALL ON public.community_post_comments TO service_role;

ALTER TABLE public.community_post_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read community comments"
  ON public.community_post_comments FOR SELECT TO authenticated
  USING (public.has_coaching_access());

CREATE POLICY "members create own community comments"
  ON public.community_post_comments FOR INSERT TO authenticated
  WITH CHECK (public.has_coaching_access() AND author_id = auth.uid());

CREATE POLICY "members or coach delete community comments"
  ON public.community_post_comments FOR DELETE TO authenticated
  USING (
    public.has_coaching_access()
    AND (author_id = auth.uid() OR public.has_role(auth.uid(), 'coach'))
  );

CREATE POLICY "members upload own community photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'community-photos'
    AND public.has_coaching_access()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "members read community photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'community-photos'
    AND public.has_coaching_access()
  );

CREATE POLICY "members or coach delete community photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'community-photos'
    AND public.has_coaching_access()
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(), 'coach'))
  );