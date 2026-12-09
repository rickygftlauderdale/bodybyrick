CREATE INDEX IF NOT EXISTS community_posts_author_id_idx ON public.community_posts (author_id);
CREATE INDEX IF NOT EXISTS community_post_comments_author_id_idx ON public.community_post_comments (author_id);

DROP POLICY IF EXISTS "members create own community posts" ON public.community_posts;
CREATE POLICY "members create own community posts"
  ON public.community_posts FOR INSERT TO authenticated
  WITH CHECK (
    public.has_coaching_access()
    AND author_id = (select auth.uid())
    AND (NOT is_official OR (select public.has_role((select auth.uid()), 'coach')))
  );

DROP POLICY IF EXISTS "members or coach delete community posts" ON public.community_posts;
CREATE POLICY "members or coach delete community posts"
  ON public.community_posts FOR DELETE TO authenticated
  USING (
    public.has_coaching_access()
    AND (author_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'coach')))
  );

DROP POLICY IF EXISTS "members add own community likes" ON public.community_post_likes;
CREATE POLICY "members add own community likes"
  ON public.community_post_likes FOR INSERT TO authenticated
  WITH CHECK (public.has_coaching_access() AND user_id = (select auth.uid()));

DROP POLICY IF EXISTS "members remove own community likes" ON public.community_post_likes;
CREATE POLICY "members remove own community likes"
  ON public.community_post_likes FOR DELETE TO authenticated
  USING (public.has_coaching_access() AND user_id = (select auth.uid()));

DROP POLICY IF EXISTS "members create own community comments" ON public.community_post_comments;
CREATE POLICY "members create own community comments"
  ON public.community_post_comments FOR INSERT TO authenticated
  WITH CHECK (public.has_coaching_access() AND author_id = (select auth.uid()));

DROP POLICY IF EXISTS "members or coach delete community comments" ON public.community_post_comments;
CREATE POLICY "members or coach delete community comments"
  ON public.community_post_comments FOR DELETE TO authenticated
  USING (
    public.has_coaching_access()
    AND (author_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'coach')))
  );