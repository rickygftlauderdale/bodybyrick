import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Only explicitly leaving clients can be finalized; ordinary unpaid clients are never gated. */
export async function finalizeRemoval(clientId: string) {
  const { data: link, error } = await supabaseAdmin.from("coach_clients").select("status, ends_at")
    .eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  if (link?.status !== "leaving" || !link.ends_at || Date.parse(link.ends_at) > Date.now()) return false;
  const ban = await supabaseAdmin.auth.admin.updateUserById(clientId, { ban_duration: "876480h" });
  if (ban.error) throw ban.error;
  const unlink = await supabaseAdmin.from("coach_clients").delete().eq("client_id", clientId)
    .eq("status", "leaving").eq("ends_at", link.ends_at);
  if (unlink.error) throw unlink.error;
  return true;
}

export async function finalizeDueRemovals(filter: { clientId?: string; coachId?: string }) {
  let query = supabaseAdmin.from("coach_clients").select("client_id").eq("status", "leaving")
    .lte("ends_at", new Date().toISOString());
  if (filter.clientId) query = query.eq("client_id", filter.clientId);
  if (filter.coachId) query = query.eq("coach_id", filter.coachId);
  const { data, error } = await query;
  if (error) throw error;
  for (const row of data ?? []) await finalizeRemoval(row.client_id);
}