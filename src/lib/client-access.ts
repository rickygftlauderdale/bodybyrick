export type ClientLink = { status: string; ends_at: string | null };

export function hasClientAccess(link: ClientLink | null, now = Date.now()): boolean {
  return link?.status === "active" || (link?.status === "leaving" && !!link.ends_at && Date.parse(link.ends_at) > now);
}

export function removalMode(status: string): "period_end" | "immediate" | "none" {
  if (["active", "trialing", "past_due"].includes(status)) return "period_end";
  if (["unpaid", "incomplete", "paused"].includes(status)) return "immediate";
  return "none";
}

export const PAYMENT_LINK_ERROR = "Your coaching account isn't active yet. Please contact Coach Rick before making payments.";