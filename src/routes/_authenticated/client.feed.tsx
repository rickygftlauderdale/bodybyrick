import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Camera, CheckCircle2, Heart, MessageCircle, Send, Share2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { communityPhotoPath, formatDisplayName, timeAgo, validateCheckinFile } from "@/lib/community";
import { demoFeed, type DemoComment } from "@/lib/client-home-demo";

export const Route = createFileRoute("/_authenticated/client/feed")({
  head: () => pageHead("Community", "Side Work community feed, gym check-in photos, and comments."),
  component: ClientFeed,
});

type RealComment = { id: string; post_id: string; author_id: string; author_name: string; body: string; created_at: string };
type RealPost = {
  id: string;
  author_id: string;
  author_name: string;
  body: string;
  photo_path: string | null;
  photo_url: string | null;
  is_verified_checkin: boolean;
  is_official: boolean;
  created_at: string;
  likes: string[];
  comments: RealComment[];
};

function DemoTag() {
  return <span className="ml-2 rounded-full border border-[var(--home-track)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Demo</span>;
}

function ClientFeed() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [official, setOfficial] = useState(false);
  const [posting, setPosting] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [demoLikes, setDemoLikes] = useState<Record<string, boolean>>({});
  const [demoAdded, setDemoAdded] = useState<Record<string, DemoComment[]>>({});

  const feed = useQuery({
    queryKey: ["community-feed"],
    enabled: !!me,
    queryFn: async (): Promise<RealPost[]> => {
      const [p, l, c] = await Promise.all([
        supabase.from("community_posts").select("id, author_id, author_name, body, photo_path, is_verified_checkin, is_official, created_at").order("created_at", { ascending: false }).limit(50),
        supabase.from("community_post_likes").select("post_id, user_id"),
        supabase.from("community_post_comments").select("id, post_id, author_id, author_name, body, created_at").order("created_at", { ascending: true }),
      ]);
      if (p.error) throw p.error;
      if (l.error) throw l.error;
      if (c.error) throw c.error;
      const posts = p.data ?? [];
      const paths = posts.map((row) => row.photo_path).filter((v): v is string => !!v);
      const urlMap = new Map<string, string>();
      if (paths.length > 0) {
        const signed = await supabase.storage.from("community-photos").createSignedUrls(paths, 3600);
        for (const item of signed.data ?? []) {
          if (item.path && item.signedUrl) urlMap.set(item.path, item.signedUrl);
        }
      }
      const likeMap = new Map<string, string[]>();
      for (const row of l.data ?? []) {
        const list = likeMap.get(row.post_id) ?? [];
        list.push(row.user_id);
        likeMap.set(row.post_id, list);
      }
      const commentMap = new Map<string, RealComment[]>();
      for (const row of c.data ?? []) {
        const list = commentMap.get(row.post_id) ?? [];
        list.push(row);
        commentMap.set(row.post_id, list);
      }
      return posts.map((row) => ({
        ...row,
        photo_url: row.photo_path ? (urlMap.get(row.photo_path) ?? null) : null,
        likes: likeMap.get(row.id) ?? [],
        comments: commentMap.get(row.id) ?? [],
      }));
    },
  });

  function pickFile(selected: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    if (!selected) { setFile(null); setPreview(null); return; }
    const err = validateCheckinFile(selected);
    if (err) { toast.error(err); return; }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  }

  async function submitPost() {
    if (!me || posting) return;
    const body = caption.trim();
    if (!body && !file) { toast.error("Add a check-in photo or write a message."); return; }
    setPosting(true);
    let uploadedPath: string | null = null;
    try {
      if (file) {
        uploadedPath = communityPhotoPath(me.id, file.type);
        const up = await supabase.storage.from("community-photos").upload(uploadedPath, file, { contentType: file.type });
        if (up.error) throw up.error;
      }
      const { error } = await supabase.from("community_posts").insert({
        author_id: me.id,
        author_name: official && me.role === "coach" ? "Side Work" : formatDisplayName(me.name, me.email),
        body,
        photo_path: uploadedPath,
        is_verified_checkin: !!uploadedPath,
        is_official: official && me.role === "coach",
      });
      if (error) {
        if (uploadedPath) await supabase.storage.from("community-photos").remove([uploadedPath]);
        throw error;
      }
      setCaption("");
      pickFile(null);
      setOfficial(false);
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["community-feed"] });
      toast.success(uploadedPath ? "Gym check-in posted!" : "Posted to Community!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't post right now.");
    } finally {
      setPosting(false);
    }
  }

  async function toggleLike(post: RealPost) {
    if (!me) return;
    const liked = post.likes.includes(me.id);
    const res = liked
      ? await supabase.from("community_post_likes").delete().eq("post_id", post.id).eq("user_id", me.id)
      : await supabase.from("community_post_likes").insert({ post_id: post.id, user_id: me.id });
    if (res.error) { toast.error("Couldn't update like."); return; }
    await qc.invalidateQueries({ queryKey: ["community-feed"] });
  }

  async function sendComment(postId: string) {
    if (!me) return;
    const body = (drafts[postId] ?? "").trim();
    if (!body) return;
    setSending(postId);
    try {
      const { error } = await supabase.from("community_post_comments").insert({
        post_id: postId,
        author_id: me.id,
        author_name: formatDisplayName(me.name, me.email),
        body,
      });
      if (error) throw error;
      setDrafts((prev) => ({ ...prev, [postId]: "" }));
      setExpanded((prev) => ({ ...prev, [postId]: true }));
      await qc.invalidateQueries({ queryKey: ["community-feed"] });
    } catch {
      toast.error("Couldn't post comment.");
    } finally {
      setSending(null);
    }
  }

  async function deletePost(post: RealPost) {
    const { error } = await supabase.from("community_posts").delete().eq("id", post.id);
    if (error) { toast.error("Couldn't delete post."); return; }
    if (post.photo_path) await supabase.storage.from("community-photos").remove([post.photo_path]);
    await qc.invalidateQueries({ queryKey: ["community-feed"] });
    toast.success("Post removed.");
  }

  async function sharePost(author: string, text: string) {
    const copy = `${author} on Side Work: ${text || "Gym check-in"}`;
    try { await navigator.clipboard.writeText(copy); toast.success("Copied to clipboard"); }
    catch { toast.info(copy); }
  }

  const realPosts = feed.data ?? [];

  return (
    <AppShell title="Community">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-3xl font-bold uppercase tracking-wide">Community</h2>
          <Button type="button" className="checkin-btn rounded-xl px-4 font-bold uppercase tracking-wider" onClick={() => setOpen(true)}>
            <Camera className="h-4 w-4" /> Check In
          </Button>
        </div>

        {feed.isLoading && <Loading />}
        {feed.isError && <p className="text-sm text-destructive">Couldn't load community posts.</p>}

        {realPosts.map((post) => {
          const liked = !!me && post.likes.includes(me.id);
          const isOpen = !!expanded[post.id];
          const canDelete = !!me && (me.id === post.author_id || me.role === "coach");
          return (
            <article key={post.id} className="home-card p-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--secondary)] font-display text-sm font-bold text-[var(--home-calories)]">
                  {post.author_name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <span className="truncate">{post.author_name}</span>
                    {post.is_official && <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--home-calories)]">Official</span>}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">{timeAgo(post.created_at)}</span>
                {canDelete && (
                  <button type="button" aria-label="Delete post" onClick={() => deletePost(post)} className="rounded-md p-1 text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {post.body && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{post.body}</p>}
              {post.photo_url && (
                <div className="relative mt-3 overflow-hidden rounded-xl border border-[var(--border)]">
                  <img src={post.photo_url} alt={`${post.author_name} gym check-in`} className="max-h-80 w-full object-cover" />
                  {post.is_verified_checkin && (
                    <span className="verified-pill absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verified Check-In
                    </span>
                  )}
                </div>
              )}
              <div className="mt-3 flex items-center gap-5 border-t border-[var(--border)] pt-3 text-xs text-muted-foreground">
                <button type="button" onClick={() => toggleLike(post)} className={`inline-flex items-center gap-1.5 font-semibold ${liked ? "text-[var(--home-protein)]" : "hover:text-foreground"}`} aria-label="Like post">
                  <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} /> {post.likes.length}
                </button>
                <button type="button" onClick={() => setExpanded((prev) => ({ ...prev, [post.id]: !prev[post.id] }))} className={`inline-flex items-center gap-1.5 font-semibold ${isOpen ? "text-[var(--home-calories)]" : "hover:text-foreground"}`} aria-label="Toggle comments">
                  <MessageCircle className="h-4 w-4" /> {post.comments.length}
                </button>
                <button type="button" onClick={() => sharePost(post.author_name, post.body)} className="inline-flex items-center gap-1.5 hover:text-foreground" aria-label="Share post">
                  <Share2 className="h-4 w-4" />
                </button>
              </div>
              {isOpen && (
                <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
                  {post.comments.length === 0 && <p className="text-xs text-muted-foreground">No comments yet. Be the first to hype them up.</p>}
                  {post.comments.map((cm) => (
                    <div key={cm.id} className="home-stat px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{cm.author_name}</span>
                        <span className="text-[11px] text-muted-foreground">{timeAgo(cm.created_at)}</span>
                      </div>
                      <p className="mt-0.5 text-sm text-foreground/90">{cm.body}</p>
                    </div>
                  ))}
                  <form className="flex items-center gap-2 pt-1" onSubmit={(e) => { e.preventDefault(); sendComment(post.id); }}>
                    <input
                      type="text"
                      value={drafts[post.id] ?? ""}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))}
                      placeholder="Write a comment..."
                      maxLength={500}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 text-sm"
                    />
                    <Button type="submit" variant="volt" size="icon" className="h-10 w-10 shrink-0 rounded-xl" disabled={sending === post.id || !(drafts[post.id] ?? "").trim()} aria-label="Send comment">
                      <Send className="h-4 w-4" />
                    </Button>
                  </form>
                </div>
              )}
            </article>
          );
        })}

        <div className="pt-2">
          <p className="eyebrow mb-3">Community highlights<DemoTag /></p>
          <div className="space-y-4">
            {demoFeed.map((post) => {
              const liked = !!demoLikes[post.id];
              const extra = demoAdded[post.id] ?? [];
              const allComments = [...post.commentList, ...extra];
              const isOpen = !!expanded[post.id];
              return (
                <article key={post.id} className="home-card p-4">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl" aria-hidden="true">{post.emoji}</span>
                    <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold">
                      <span className="truncate">{post.author}</span>
                      {post.official && <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--home-calories)]">Official</span>}
                      <DemoTag />
                    </p>
                    <span className="text-xs text-muted-foreground">{post.when}</span>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed">{post.text}</p>
                  {post.verifiedCheckin && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--home-carbs)]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verified Check-In
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-5 border-t border-[var(--border)] pt-3 text-xs text-muted-foreground">
                    <button type="button" onClick={() => setDemoLikes((p) => ({ ...p, [post.id]: !p[post.id] }))} className={`inline-flex items-center gap-1.5 font-semibold ${liked ? "text-[var(--home-protein)]" : "hover:text-foreground"}`}>
                      <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} /> {post.likes + (liked ? 1 : 0)}
                    </button>
                    <button type="button" onClick={() => setExpanded((p) => ({ ...p, [post.id]: !p[post.id] }))} className={`inline-flex items-center gap-1.5 font-semibold ${isOpen ? "text-[var(--home-calories)]" : "hover:text-foreground"}`}>
                      <MessageCircle className="h-4 w-4" /> {allComments.length}
                    </button>
                    <button type="button" onClick={() => sharePost(post.author, post.text)} className="inline-flex items-center gap-1.5 hover:text-foreground" aria-label="Share demo post">
                      <Share2 className="h-4 w-4" />
                    </button>
                  </div>
                  {isOpen && (
                    <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
                      {allComments.map((cm) => (
                        <div key={cm.id} className="home-stat px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold"><span aria-hidden="true">{cm.emoji} </span>{cm.author}</span>
                            <span className="text-[11px] text-muted-foreground">{cm.when}</span>
                          </div>
                          <p className="mt-0.5 text-sm text-foreground/90">{cm.text}</p>
                        </div>
                      ))}
                      <form className="flex items-center gap-2 pt-1" onSubmit={(e) => {
                        e.preventDefault();
                        const text = (drafts[post.id] ?? "").trim();
                        if (!text) return;
                        setDemoAdded((p) => ({ ...p, [post.id]: [...(p[post.id] ?? []), { id: `local-${Date.now()}`, emoji: "💬", author: formatDisplayName(me?.name, me?.email), when: "Just now", text }] }));
                        setDrafts((p) => ({ ...p, [post.id]: "" }));
                        toast.info("Demo comment shown locally — use Check In to post for real.");
                      }}>
                        <input type="text" value={drafts[post.id] ?? ""} onChange={(e) => setDrafts((p) => ({ ...p, [post.id]: e.target.value }))} placeholder="Write a comment..." maxLength={500} className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 text-sm" />
                        <Button type="submit" variant="volt" size="icon" className="h-10 w-10 shrink-0 rounded-xl" disabled={!(drafts[post.id] ?? "").trim()} aria-label="Send demo comment"><Send className="h-4 w-4" /></Button>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="home-card max-w-md border-[var(--border)] text-foreground">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-bold uppercase">Gym Check-In</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Take a photo at the gym to verify your workout, or share a win with the Side Work crew.</p>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
          {preview ? (
            <div className="relative overflow-hidden rounded-xl border border-[var(--border)]">
              <img src={preview} alt="Check-in preview" className="max-h-60 w-full object-cover" />
              <button type="button" onClick={() => pickFile(null)} aria-label="Remove photo" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-background/80 text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/60 py-8 text-center hover:bg-[var(--secondary)]">
              <Camera className="h-8 w-8 text-[var(--home-calories)]" />
              <span className="text-sm font-bold text-[var(--home-calories)]">Take Gym Selfie</span>
              <span className="text-xs text-muted-foreground">JPG, PNG, WebP, or HEIC · up to 10 MB</span>
            </button>
          )}
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Just crushed a double shift and leg day..."
            rows={3}
            maxLength={1000}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--secondary)] p-3 text-sm"
          />
          {me?.role === "coach" && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={official} onChange={(e) => setOfficial(e.target.checked)} />
              Post as Side Work Official
            </label>
          )}
          <Button type="button" variant="volt" size="lg" className="w-full rounded-xl" disabled={posting || (!caption.trim() && !file)} onClick={submitPost}>
            {posting ? "Posting..." : "Post Check-In"}
          </Button>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}