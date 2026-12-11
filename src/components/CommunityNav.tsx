import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { communityNavigation } from "@/lib/client-navigation";

export function CommunityNav() {
  const path = useRouterState({ select: (state) => state.location.pathname }).replace(/\/$/, "");
  return (
    <nav aria-label="Community sections" className="mb-5 grid grid-cols-4 gap-1 rounded-lg border bg-card p-1">
      {communityNavigation.map((item) => (
        <Button key={item.to} asChild variant={path === item.to ? "volt" : "ghost"} size="sm" className="min-w-0 px-1 text-xs sm:text-sm">
          <Link to={item.to} activeOptions={{ exact: true }} aria-current={path === item.to ? "page" : undefined}>{item.label}</Link>
        </Button>
      ))}
    </nav>
  );
}