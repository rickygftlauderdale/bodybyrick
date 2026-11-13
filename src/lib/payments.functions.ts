import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { type StripeEnv, createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";
import { PLAN_IDS, noCardTrialOptions, type CheckoutMode, cancellationDate } from "@/lib/billing";

import { hasClientAccess, PAYMENT_LINK_ERROR } from "@/lib/client-access";

async function assertPaymentLink(supabase: any, userId: string) {
  const { data: link, error } = await supabase.from("coach_clients").select("status, ends_at, trial_ends_at").eq("client_id", userId).maybeSingle();
  if (error || !hasClientAccess(link)) throw new Error(PAYMENT_LINK_ERROR);
  if (link.status === "leaving") throw new Error("Your plan is ending at Coach Rick’s request. Contact him before changing billing.");
  return link;
}

type Env = { environment: StripeEnv };
const envOk = (e: unknown): e is StripeEnv => e === "sandbox" || e === "live";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeReturnUrl(url: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.hostname !== "localhost") throw new Error("Bad return URL");
  return url;
}

async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string | undefined; userId?: string | undefined },
): Promise<string> {
  if (options.userId && !/^[a-zA-Z0-9_-]+$/.test(options.userId)) throw new Error("Invalid userId");
  if (options.userId) {
    const found = await stripe.customers.search({ query: `metadata['userId']:'${options.userId}'`, limit: 1 });
    if (found.data[0]) return found.data[0].id;
  }
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    if (existing.data[0]) {
      const customer = existing.data[0];
      if (options.userId && customer.metadata?.["userId"] !== options.userId) {
        await stripe.customers.update(customer.id, { metadata: { ...customer.metadata, userId: options.userId } });
      }
      return customer.id;
    }
  }
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    ...(options.userId && { metadata: { userId: options.userId } }),
  });
  return created.id;
}

/** Collect sales tax when the account has tax set up; until then (e.g. unclaimed test account) charge without it. */
async function createWithTax(stripe: ReturnType<typeof createStripeClient>, params: any) {
  try {
    return await stripe.checkout.sessions.create({ ...params, customer_update: { address: "auto" }, automatic_tax: { enabled: true } });
  } catch (e) {
    if (!/head office address|automatic tax|tax settings/i.test(getStripeErrorMessage(e))) throw e;
    return await stripe.checkout.sessions.create(params);
  }
}

async function latestSub(supabase: any, userId: string, environment: StripeEnv) {
  const { data } = await supabase
    .from("subscriptions").select("*")
    .eq("user_id", userId).eq("environment", environment)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data as null | { stripe_subscription_id: string; status: string; trial_end: string | null; price_id: string };
}

const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];

/** Start a monthly plan with an explicit trial or immediate-payment choice. */
export const createPlanCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { priceId: string; returnUrl: string; mode?: CheckoutMode } & Env) => {
    if (!PLAN_IDS.includes(d.priceId)) throw new Error("Unknown plan");
    if (!envOk(d.environment)) throw new Error("Bad environment");
    if (d.mode !== undefined && d.mode !== "trial" && d.mode !== "pay_now") throw new Error("Bad checkout option");
    return { ...d, returnUrl: safeReturnUrl(d.returnUrl) };
  })
  .handler(async ({ data, context }): Promise<{ clientSecret: string } | { error: string }> => {
    try {
      const link = await assertPaymentLink(context.supabase, context.userId);
      const { supabase, userId } = context;
      const { data: rows, error: rowsError } = await supabase.from("subscriptions").select("status").eq("user_id", userId).eq("environment", data.environment);
      if (rowsError) throw rowsError;
      if (rows?.some((r) => LIVE_STATUSES.includes(r.status))) return { error: "You already have a plan. Use “Switch to this plan” instead." };
      const firstTime = !rows?.length;
      const { data: { user } } = await supabase.auth.getUser();
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [data.priceId] });
      if (!prices.data[0]) return { error: "Plan price not found" };
      const customer = await resolveOrCreateCustomer(stripe, { email: user?.email ?? undefined, userId });
      const session = await createWithTax(stripe, {
        line_items: [{ price: prices.data[0].id, quantity: 1 }],
        mode: "subscription",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        customer,
        metadata: { userId, managed_payments: "false" },
        subscription_data: {
          metadata: { userId },
          ...noCardTrialOptions(data.mode ?? "trial", firstTime, link.trial_ends_at),
        },
      });
      return { clientSecret: session.client_secret ?? "" };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

/** Pay a coach-set in-person session offer (custom negotiated amount). */
export const createSessionOfferCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { requestId: string; returnUrl: string } & Env) => {
    if (!UUID.test(d.requestId)) throw new Error("Bad offer");
    if (!envOk(d.environment)) throw new Error("Bad environment");
    return { ...d, returnUrl: safeReturnUrl(d.returnUrl) };
  })
  .handler(async ({ data, context }): Promise<{ clientSecret: string } | { error: string }> => {
    try {
      await assertPaymentLink(context.supabase, context.userId);
      const { supabase, userId } = context;
      const { data: req } = await supabase.from("payment_requests").select("*").eq("id", data.requestId).eq("client_id", userId).maybeSingle();
      if (!req) return { error: "Offer not found" };
      if (req.status !== "pending") return { error: "This offer is already paid" };
      const { data: { user } } = await supabase.auth.getUser();
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: ["in_person_single"] });
      if (!prices.data[0]) return { error: "Session product not found" };
      const p = prices.data[0].product;
      const productId = typeof p === "string" ? p : p.id;
      const customer = await resolveOrCreateCustomer(stripe, { email: user?.email ?? undefined, userId });
      const label = `${req.sessions} in-person session${req.sessions > 1 ? "s" : ""}`;
      const session = await createWithTax(stripe, {
        line_items: [{ price_data: { currency: "usd", product: productId, unit_amount: req.amount_cents }, quantity: 1 }],
        mode: "payment",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        customer,
        payment_intent_data: { description: label, metadata: { userId, requestId: req.id } },
        metadata: { userId, requestId: req.id, managed_payments: "false" },
      });
      return { clientSecret: session.client_secret ?? "" };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

/** Cancel with 30 days' notice; the final partial month is billed proportionally. Trials just stop. */
export const cancelPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: Env) => { if (!envOk(d.environment)) throw new Error("Bad environment"); return d; })
  .handler(async ({ data, context }): Promise<{ cancelAt: string } | { error: string }> => {
    try {
      await assertPaymentLink(context.supabase, context.userId);
      const sub = await latestSub(context.supabase, context.userId, data.environment);
      if (!sub || !LIVE_STATUSES.includes(sub.status)) return { error: "No active plan" };
      const { at } = cancellationDate(new Date(), sub.trial_end ? new Date(sub.trial_end) : null);
      const stripe = createStripeClient(data.environment);
      await stripe.subscriptions.update(sub.stripe_subscription_id, {
        cancel_at: Math.floor(at.getTime() / 1000),
        proration_behavior: "create_prorations",
      });
      return { cancelAt: at.toISOString() };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

/** Undo a pending cancellation. */
export const keepPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: Env) => { if (!envOk(d.environment)) throw new Error("Bad environment"); return d; })
  .handler(async ({ data, context }): Promise<{ ok: true } | { error: string }> => {
    try {
      await assertPaymentLink(context.supabase, context.userId);
      const sub = await latestSub(context.supabase, context.userId, data.environment);
      if (!sub) return { error: "No plan" };
      const stripe = createStripeClient(data.environment);
      await stripe.subscriptions.update(sub.stripe_subscription_id, { cancel_at: null, proration_behavior: "none" } as any);
      return { ok: true };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

/** Switch plans; the new price applies from the next monthly renewal (no mid-month proration). */
export const changePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { priceId: string } & Env) => {
    if (!PLAN_IDS.includes(d.priceId)) throw new Error("Unknown plan");
    if (!envOk(d.environment)) throw new Error("Bad environment");
    return d;
  })
  .handler(async ({ data, context }): Promise<{ ok: true } | { error: string }> => {
    try {
      await assertPaymentLink(context.supabase, context.userId);
      const sub = await latestSub(context.supabase, context.userId, data.environment);
      if (!sub || !LIVE_STATUSES.includes(sub.status)) return { error: "No active plan" };
      if (sub.price_id === data.priceId) return { error: "You're already on this plan" };
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [data.priceId] });
      if (!prices.data[0]) return { error: "Plan price not found" };
      const current = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
      if (!current.items.data[0]) return { error: "Plan item not found" };
      await stripe.subscriptions.update(sub.stripe_subscription_id, {
        items: [{ id: current.items.data[0].id, price: prices.data[0].id }],
        proration_behavior: "none",
      });
      return { ok: true };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

/** Card / invoices portal (opens in a new tab). */
export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { returnUrl: string } & Env) => {
    if (!envOk(d.environment)) throw new Error("Bad environment");
    return { ...d, returnUrl: safeReturnUrl(d.returnUrl) };
  })
  .handler(async ({ data, context }): Promise<{ url: string } | { error: string }> => {
    try {
      await assertPaymentLink(context.supabase, context.userId);
      const { data: row } = await context.supabase.from("subscriptions").select("stripe_customer_id")
        .eq("user_id", context.userId).eq("environment", data.environment)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!row) return { error: "No billing account yet" };
      const stripe = createStripeClient(data.environment);
      const portal = await stripe.billingPortal.sessions.create({ customer: row.stripe_customer_id, return_url: data.returnUrl });
      return { url: portal.url };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });
