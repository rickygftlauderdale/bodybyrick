import type { CheckoutMode } from "@/lib/billing";

export const PUBLIC_APP_URL = "https://bodybyrickfitness.com";

export function inviteJoinUrl(code: string, mode: CheckoutMode): string {
  return `${PUBLIC_APP_URL}/join/${code}?mode=${mode}`;
}

export function freeTrialJoinUrl(code: string): string {
  return inviteJoinUrl(code, "trial");
}
