/** Signed webhook payloads only; a redirect or an open form is not payment proof. */
export function checkoutGrantsAccess(session: { mode?: string; status?: string; payment_status?: string; payment_method_collection?: string }, subscriptionStatus: string): boolean {
  return session.mode === "subscription" && session.status === "complete" &&
    (session.payment_status === "paid" || (session.payment_status === "no_payment_required" && subscriptionStatus === "trialing" && session.payment_method_collection === "always"));
}