import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { checkClientRemovals } from "@/lib/client-access.functions";
import { unitOf, type WeightUnit } from "@/lib/units";

export type Me = {
  id: string;
  email: string;
  name: string;
  role: "coach" | "client" | null;
  linkStatus: string | null;
  coachingAccess: boolean;
  unit: WeightUnit;
};

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async (): Promise<Me | null> => {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return null;
    await checkClientRemovals();
    const [{ data: roles }, { data: profile }, { data: linkStatus }, access] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.from("profiles").select("full_name, unit").eq("id", user.id).maybeSingle(),
      supabase.rpc("my_link_status"),
      supabase.rpc("has_coaching_access"),
    ]);
    if (access.error) throw access.error;
    const role = roles?.some((r) => r.role === "coach")
      ? "coach"
      : roles?.some((r) => r.role === "client")
        ? "client"
        : null;
    return { id: user.id, email: user.email ?? "", name: profile?.full_name || user.email || "", role, linkStatus: (linkStatus as string | null) ?? null, coachingAccess: access.data === true, unit: unitOf(profile?.unit) };
  },
  staleTime: 60_000,
});

export function useMe() {
  return useQuery({ ...meQuery, refetchInterval: 30_000 });
}

export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
    : "";

/** Next check-in due date given the last check-in time and interval in weeks. */
export function checkinDue(lastCreatedAt: string | null, intervalWeeks: number, now = new Date()) {
  if (!lastCreatedAt) return { due: true, dueDate: now };
  const dueDate = new Date(new Date(lastCreatedAt).getTime() + intervalWeeks * 7 * 86400000);
  return { due: dueDate.getTime() <= now.getTime(), dueDate };
}
