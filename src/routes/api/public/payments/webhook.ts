import { createFileRoute } from "@tanstack/react-router";
import { type StripeEnv, verifyWebhook, createStripeClient } from "@/lib/stripe.server";
import { planName } from "@/lib/billing";

const iso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

async function upsertSub(sub: any, env: StripeEnv) {
  const userId = sub.metadata?.userId;
  if (!userId) return console.error("subscription without userId", sub.id);
  const item = sub.items?.data?.[0];
  const priceId = item?.price?.lookup_key || item?.price?.metadata?.lovable_external_id || item?.price?.id;
  const db = await admin();
  const { data: existing } = await db.from("subscriptions").select("id").eq("stripe_subscription_id", sub.id).maybeSingle();
  const { error: writeError } = await db.from("subscriptions").upsert(
    {
      user_id: userId,
      stripe_subscription_id: sub.id,
      stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
      product_id: typeof item?.price?.product === "string" ? item.price.product : item?.price?.product?.id ?? "",
      price_id: priceId ?? "",
      status: sub.status,
      current_period_start: iso(item?.current_period_start ?? sub.current_period_start),
      current_period_end: iso(item?.current_period_end ?? sub.current_period_end),
      cancel_at_period_end: !!sub.cancel_at_period_end,
      cancel_at: iso(sub.cancel_at),
      trial_end: iso(sub.trial_end),
      environment: env,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "stripe_subscription_id" },
  );
  if (writeError) throw writeError;
  if (sub.status === "canceled") {
    const { finalizeRemoval } = await import("@/lib/client-removal.server");
    await finalizeRemoval(userId);
  }
  if (!existing) {
    const { data: link } = await db.from("coach_clients").select("coach_id").eq("client_id", userId).maybeSingle();
    const { data: p } = await db.from("profiles").select("full_name").eq("id", userId).maybeSingle();
    if (link) {
      await db.from("notifications").insert({
        user_id: link.coach_id,
        title: `${p?.full_name || "A client"} started ${planName(priceId)}${sub.status === "trialing" ? " (14-day trial)" : ""}`,
        link: `/coach/clients/${userId}`,
      });
    }
  }
}

async function markOfferPaid(session: any, env: StripeEnv) {
  const requestId = session.metadata?.requestId;
  if (!requestId || session.payment_status === "unpaid") return;
  const db = await admin();
  const { data: req } = await db.from("payment_requests")
    .update({ status: "paid", paid_at: new Date().toISOString(), environment: env })
    .eq("id", requestId).eq("status", "pending").select("coach_id, client_id, sessions").maybeSingle();
  if (req) {
    const { data: p } = await db.from("profiles").select("full_name").eq("id", req.client_id).maybeSingle();
    await db.from("notifications").insert({
      user_id: req.coach_id,
      title: `${p?.full_name || "A client"} paid for ${req.sessions} in-person session${req.sessions > 1 ? "s" : ""}`,
      link: `/coach/clients/${req.client_id}`,
    });
  }
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawEnv = new URL(request.url).searchParams.get("env");
        if (rawEnv !== "sandbox" && rawEnv !== "live") return Response.json({ received: true, ignored: "invalid env" });
        const env: StripeEnv = rawEnv;
        try {
          const event = await verifyWebhook(request, env);
          const obj = event.data.object;
          switch (event.type) {
            case "customer.subscription.created":
            case "customer.subscription.updated":
            case "customer.subscription.deleted":
              await upsertSub(obj, env);
              break;
            case "checkout.session.completed":
            case "checkout.session.async_payment_succeeded":
              if (obj.mode === "subscription" && obj.status === "complete" && obj.payment_status !== "unpaid" && obj.metadata?.userId && obj.subscription) {
                const stripe = createStripeClient(env);
                const sub = await stripe.subscriptions.retrieve(typeof obj.subscription === "string" ? obj.subscription : obj.subscription.id);
                if (sub.metadata["userId"] !== obj.metadata.userId || (typeof sub.customer === "string" ? sub.customer : sub.customer.id) !== (typeof obj.customer === "string" ? obj.customer : obj.customer?.id)) throw new Error("Checkout ownership mismatch");
                if (obj.payment_status === "paid" || (sub.status === "trialing" && obj.payment_method_collection === "always")) {
                  await upsertSub(sub, env);
                  const db = await admin();
                  const { error } = await db.from("subscriptions").update({ checkout_verified: true }).eq("stripe_subscription_id", sub.id).eq("user_id", obj.metadata.userId).eq("environment", env);
                  if (error) throw error;
                }
              }
              await markOfferPaid(obj, env);
              break;
            default:
              break;
          }
          return Response.json({ received: true });
        } catch (e) {
          console.error("Webhook error:", e);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
