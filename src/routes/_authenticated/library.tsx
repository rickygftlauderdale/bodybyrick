import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/AppShell";
import { ExerciseLibrary } from "@/components/ExerciseLibrary";
import { libraryQuery } from "@/lib/library";
export const Route = createFileRoute("/_authenticated/library")({
  head: () => pageHead("Exercise library", "Your coach's exercise videos, cues, instructions and alternatives."),
  loader: ({ context }) => context.queryClient.ensureQueryData(libraryQuery),
  component: ExerciseLibrary,
});