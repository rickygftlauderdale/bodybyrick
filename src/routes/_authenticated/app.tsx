import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMe } from "@/lib/me";
import { Loading, pageHead } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => pageHead("Home"),
  component: AppRedirect,
});

function AppRedirect() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <Loading />;
  if (me?.role === "coach") return <Navigate to="/coach" replace />;
  if (me?.role === "client") return <Navigate to="/client/home" replace />;
  return (
    <div className="mx-auto max-w-sm p-8 text-center text-sm text-muted-foreground">
      Your account isn't linked to a coach yet. Ask your coach to send you an invite.
    </div>
  );
}
