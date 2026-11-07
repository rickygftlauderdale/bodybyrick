import { useQuery } from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { CheckoutMode } from "@/lib/billing";

/** Resume a validated saved login; never bypass the existing /app access gate. */
export function SavedSignIn({ children, billingMode }: { children: ReactNode; billingMode?: CheckoutMode | undefined }) {
  const { data: user, isPending } = useQuery({
    queryKey: ["saved-sign-in"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return data.user;
    },
    staleTime: 0,
    retry: false,
  });

  if (isPending) return <main className="grid min-h-screen place-items-center bg-background" aria-busy="true"><span className="text-muted-foreground" role="status">Opening Body By Rick…</span></main>;
  if (user) return billingMode
    ? <Navigate to="/client/plans" search={{ mode: billingMode }} replace />
    : <Navigate to="/app" replace />;
  return children;
}