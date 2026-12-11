import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { videoLink } from "@/lib/exercise-media";
import type { Exercise } from "@/lib/library";

export function ExerciseVideo({ exercise }: { exercise: Exercise }) {
  const linked = exercise.video_url ? videoLink(exercise.video_url) : null;
  const { data: url, isLoading, error } = useQuery({
    queryKey: ["exercise-video", exercise.video_path],
    enabled: !!exercise.video_path,
    staleTime: 240_000,
    refetchInterval: 240_000,
    queryFn: async () => {
      if (!exercise.video_path) return null;
      const { data, error } = await supabase.storage.from("exercise-videos").createSignedUrl(exercise.video_path, 300);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  if (linked) return <iframe className="aspect-video w-full rounded-md border bg-secondary" src={linked.embed} title={`${exercise.name} exercise video`} allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
  if (url) return <video className="aspect-video w-full rounded-md bg-secondary object-contain" src={url} controls playsInline preload="metadata" />;
  if (exercise.video_path) return <p className="text-sm text-muted-foreground">{isLoading ? "Loading video…" : error ? "Video unavailable. Please try again." : ""}</p>;
  return null;
}