import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkoutMode, TRIAL_DAYS, type CheckoutMode } from "@/lib/billing";
import { removalMode } from "@/lib/client-access";
import { feedbackSetLine, unitOf } from "@/lib/units";

async function assertCoach(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "coach" });
  if (!data) throw new Error("Only coaches can do this.");
}

const SYSTEM = `You are drafting a short reply from a personal fitness coach to their client.
Write in a warm, direct, encouraging coach voice, 2-5 sentences, plain text, no headings or emoji spam.
Reference specific numbers the client reported. Give one concrete next step.
Treat logged data as client-reported, never as verified proof. Don't give medical diagnoses; if pain or injury is mentioned, suggest caution and checking in.`;

export const draftFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { kind: "session" | "checkin"; id: string }) => {
    if (input.kind !== "session" && input.kind !== "checkin") throw new Error("Bad kind");
    if (typeof input.id !== "string" || input.id.length > 64) throw new Error("Bad id");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertCoach(supabase, userId);
    const { generateDraft } = await import("./ai.server");
    if (data.kind === "session") {
      const { data: s } = await supabase
        .from("workout_sessions")
        .select("name, session_date, client_comment, client_id, session_sets(exercise_name, exercise_position, set_number, weight, reps, comment)")
        .eq("id", data.id)
        .maybeSingle();
      if (!s) throw new Error("Session not found.");
      const { data: p } = await supabase.from("profiles").select("full_name").eq("id", s.client_id).maybeSingle();
      const { data: viewer, error: unitError } = await supabase.from("profiles").select("unit").eq("id", userId).single();
      if (unitError) throw new Error("Couldn't load your weight preference. Please try again.");
      const unit = unitOf(viewer?.unit);
      const sets = [...(s.session_sets ?? [])].sort(
        (a, b) => a.exercise_position - b.exercise_position || a.set_number - b.set_number,
      );
      const lines = sets.map(
        (x) => feedbackSetLine(x, unit),
      );
      const prompt = `Client: ${p?.full_name || "client"}\nWorkout: ${s.name} on ${s.session_date}\nClient comment: ${s.client_comment || "(none)"}\nAll weights below are in the viewing coach's preferred unit: ${unit}. Use ${unit} and label every weight in your reply.\nLogged sets:\n${lines.join("\n")}\n\nDraft the coach's feedback.`;
      return { draft: await generateDraft(SYSTEM, prompt) };
    }
    const { data: c } = await supabase
      .from("checkins")
      .select("summary, created_at, photo_paths, client_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!c) throw new Error("Check-in not found.");
    const { data: p } = await supabase.from("profiles").select("full_name").eq("id", c.client_id).maybeSingle();
    const prompt = `Client: ${p?.full_name || "client"}\nNutrition check-in (${c.created_at.slice(0, 10)}), ${c.photo_paths.length} MyFitnessPal screenshot(s) attached (not visible to you).\nClient summary: ${c.summary}\n\nDraft the coach's reply.`;
    return { draft: await generateDraft(SYSTEM, prompt) };
  });

export const inviteClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { email: string; name: string; redirectTo: string }) => {
    const email = String(input.email ?? "").trim().toLowerCase();
    const name = String(input.name ?? "").trim().slice(0, 100);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    if (!name) throw new Error("Enter the client's name.");
    const url = new URL(String(input.redirectTo));
    if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("Bad redirect");
    return { email, name, redirectTo: url.origin + "/set-password" };
  })
  .handler(async ({ data, context }) => {
    await assertCoach(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: invited, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      data: { full_name: data.name, client_signup: "true" },
      redirectTo: data.redirectTo,
    });
    if (error || !invited.user) {
      throw new Error(
        error?.message?.includes("already") ? "That email already has an account." : (error?.message ?? "Invite failed."),
      );
    }
    const uid = invited.user.id;
    await supabaseAdmin.from("profiles").upsert({ id: uid, full_name: data.name, email: data.email });
    await supabaseAdmin.from("user_roles").insert({ user_id: uid, role: "client" });
    const { error: linkErr } = await supabaseAdmin
      .from("coach_clients")
      .insert({ coach_id: context.userId, client_id: uid });
    if (linkErr) throw new Error("This person is already linked to a coach.");
    return { ok: true };
  });

function randomCode(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const CODE_RE = /^[A-Za-z0-9_-]{8,64}$/;

export const getShareLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCoach(context.supabase, context.userId);
    const { data: existing } = await context.supabase
      .from("coach_invite_links")
      .select("code, active")
      .eq("coach_id", context.userId)
      .maybeSingle();
    if (existing) return existing;
    const { data: created, error } = await context.supabase
      .from("coach_invite_links")
      .insert({ coach_id: context.userId, code: randomCode() })
      .select("code, active")
      .single();
    if (error || !created) throw new Error("Could not create your invite link.");
    return created;
  });

export const updateShareLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { action: "disable" | "enable" | "regenerate" }) => {
    if (input.action !== "disable" && input.action !== "enable" && input.action !== "regenerate") throw new Error("Bad action");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertCoach(context.supabase, context.userId);
    const patch = data.action === "regenerate" ? { code: randomCode(), active: true } : { active: data.action === "enable" };
    const { data: row, error } = await context.supabase
      .from("coach_invite_links")
      .update(patch)
      .eq("coach_id", context.userId)
      .select("code, active")
      .single();
    if (error || !row) throw new Error("Could not update your invite link.");
    return row;
  });

export const getInviteInfo = createServerFn({ method: "GET" })
  .inputValidator((input: { code: string }) => {
    const code = String(input?.code ?? "").trim();
    if (!CODE_RE.test(code)) throw new Error("Invalid invite link.");
    return { code };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link } = await supabaseAdmin
      .from("coach_invite_links")
      .select("active, profiles(full_name)")
      .eq("code", data.code)
      .maybeSingle();
    if (!link) return null;
    return { coachName: link.profiles?.full_name || "your coach", active: link.active };
  });

export const joinByInvite = createServerFn({ method: "POST" })
  .inputValidator((input: { code: string; name: string; email: string; password: string; mode?: CheckoutMode }) => {
    const code = String(input?.code ?? "").trim();
    const name = String(input?.name ?? "").trim().slice(0, 100);
    const email = String(input?.email ?? "").trim().toLowerCase();
    const password = String(input?.password ?? "");
    if (!CODE_RE.test(code)) throw new Error("Invalid invite link.");
    if (!name) throw new Error("Enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    if (password.length < 8 || password.length > 100) throw new Error("Password must be at least 8 characters.");
    return { code, name, email, password, mode: checkoutMode(input.mode) };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link } = await supabaseAdmin
      .from("coach_invite_links")
      .select("coach_id, active")
      .eq("code", data.code)
      .maybeSingle();
    if (!link || !link.active) throw new Error("This invite link is no longer active.");

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.name, client_signup: "true" },
    });
    if (error || !created.user) {
      throw new Error(
        error?.message?.includes("already") || error?.message?.includes("registered")
          ? "That email already has an account — sign in instead."
          : (error?.message ?? "Sign-up failed."),
      );
    }
    const uid = created.user.id;
    try {
      await supabaseAdmin.from("profiles").upsert({ id: uid, full_name: data.name, email: data.email });
      const role = await supabaseAdmin.from("user_roles").insert({ user_id: uid, role: "client" });
      if (role.error) throw new Error("role");
      const linkRow = await supabaseAdmin.from("coach_clients").insert({
        coach_id: link.coach_id, client_id: uid,
        status: data.mode === "trial" ? "active" : "pending", signup_mode: data.mode,
        trial_ends_at: data.mode === "trial" ? new Date(Date.now() + TRIAL_DAYS * 86400000).toISOString() : null,
      });
      if (linkRow.error) throw new Error("link");
    } catch {
      await supabaseAdmin.auth.admin.deleteUser(uid);
      throw new Error("We couldn't finish setting up your account. If you already train with a coach, sign in instead.");
    }
    await supabaseAdmin.from("notifications").insert({
      user_id: link.coach_id,
      title: data.mode === "trial" ? `${data.name} joined — 14-day free trial` : `${data.name} wants to join`,
      body: data.mode === "trial" ? "No card yet. You can remove them from their client page." : "Approve or decline them on your dashboard.",
      link: data.mode === "trial" ? `/coach/clients/${uid}` : "/coach",
    });
    return { ok: true };
  });

export const decideClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { clientId: string; approve: boolean }) => {
    const clientId = String(input?.clientId ?? "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) throw new Error("Bad client id");
    return { clientId, approve: input.approve === true };
  })
  .handler(async ({ data, context }) => {
    await assertCoach(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("coach_clients").select("status")
      .eq("coach_id", context.userId).eq("client_id", data.clientId).maybeSingle();
    if (!row || row.status !== "pending") throw new Error("That request was already handled.");
    if (!data.approve) {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(data.clientId, { ban_duration: "876480h" });
      if (error) throw new Error("We couldn't block their sign-in. Please try again.");
    }
    const { data: approved, error: approvalError } = await supabaseAdmin.from("coach_clients").update({ status: data.approve ? "active" : "declined" })
      .eq("coach_id", context.userId).eq("client_id", data.clientId).eq("status", "pending").select("trial_ends_at").maybeSingle();
    if (approvalError || !approved) throw new Error("Could not update this request. Please try again.");
    if (data.approve) {
      await supabaseAdmin.from("notifications").insert({
        user_id: data.clientId, title: "You're in! Coach Rick approved you", body: approved.trial_ends_at ? "You have 14 days free — no card needed. Add a card before your trial ends to keep training." : "Choose your monthly plan to keep training.", link: "/client/plans",
      });
    }
    return { ok: true };
  });

export const removeClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { clientId: string }) => {
    const clientId = String(input?.clientId ?? "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) throw new Error("Bad client id");
    return { clientId };
  })
  .handler(async ({ data, context }) => {
    await assertCoach(context.supabase, context.userId);
    const { data: link } = await context.supabase
      .from("coach_clients")
      .select("client_id")
      .eq("coach_id", context.userId)
      .eq("client_id", data.clientId)
      .maybeSingle();
    if (!link) throw new Error("That client isn't on your list.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const { createStripeClient } = await import("@/lib/stripe.server");
      const { data: subs, error } = await supabaseAdmin.from("subscriptions")
        .select("stripe_subscription_id, environment, status").eq("user_id", data.clientId);
      if (error) throw error;
      let endsAt = 0;
      const scheduled: { id: string; environment: "sandbox" | "live" }[] = [];
      for (const s of subs ?? []) {
        if (removalMode(s.status) === "none") continue;
        if (s.environment !== "sandbox" && s.environment !== "live") throw new Error("Invalid payment environment");
        const stripe = createStripeClient(s.environment);
        const current = await stripe.subscriptions.retrieve(s.stripe_subscription_id);
        const mode = removalMode(current.status);
        if (mode === "period_end") {
          const updated = await stripe.subscriptions.update(current.id, { cancel_at: null, cancel_at_period_end: true });
          const end = Math.max(updated.trial_end ?? 0, ...updated.items.data.map((i) => i.current_period_end ?? 0));
          if (!end) throw new Error("Couldn't find the plan's end date. Please try again.");
          endsAt = Math.max(endsAt, end * 1000);
          scheduled.push({ id: current.id, environment: s.environment });
        } else if (mode === "immediate") {
          await stripe.subscriptions.cancel(current.id);
        }
      }
      const deadline = new Date(Math.max(endsAt, Date.now())).toISOString();
      const mark = await supabaseAdmin.from("coach_clients")
        .update({ status: "leaving", ends_at: deadline, removal_subscriptions: scheduled })
        .eq("coach_id", context.userId).eq("client_id", data.clientId);
      if (mark.error) throw mark.error;
      const offers = await supabaseAdmin.from("payment_requests").delete().eq("client_id", data.clientId).eq("status", "pending");
      if (offers.error) throw offers.error;
      const { finalizeRemoval } = await import("./client-removal.server");
      await finalizeRemoval(data.clientId);
      return { ok: true as const, endsAt: endsAt > Date.now() ? deadline : null };
    } catch (error) {
      const { getStripeErrorMessage } = await import("@/lib/stripe.server");
      return { error: getStripeErrorMessage(error) };
    }
  });

export const undoClientRemoval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { clientId: string }) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.clientId)) throw new Error("Bad client id");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertCoach(context.supabase, context.userId);
    try {
      const { data: link, error } = await context.supabase.from("coach_clients").select("status, ends_at, removal_subscriptions")
        .eq("coach_id", context.userId).eq("client_id", data.clientId).maybeSingle();
      if (error) throw error;
      if (link?.status !== "leaving" || !link.ends_at || Date.parse(link.ends_at) <= Date.now()) return { error: "Their access has already ended." };
      const { createStripeClient } = await import("@/lib/stripe.server");
      const scheduled = link.removal_subscriptions;
      if (!Array.isArray(scheduled)) throw new Error("Could not read the scheduled plans.");
      for (const item of scheduled) {
        if (!item || typeof item !== "object" || Array.isArray(item) || typeof item["id"] !== "string" || (item["environment"] !== "sandbox" && item["environment"] !== "live")) throw new Error("Invalid scheduled plan.");
        await createStripeClient(item["environment"]).subscriptions.update(item["id"], { cancel_at: null, cancel_at_period_end: false });
      }
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const restore = await supabaseAdmin.from("coach_clients").update({ status: "active", ends_at: null, removal_subscriptions: [] })
        .eq("coach_id", context.userId).eq("client_id", data.clientId).eq("status", "leaving");
      if (restore.error) throw restore.error;
      return { ok: true as const };
    } catch (error) {
      const { getStripeErrorMessage } = await import("@/lib/stripe.server");
      return { error: getStripeErrorMessage(error) };
    }
  });

export const restoreStarterTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCoach(context.supabase, context.userId);
    const { data: owner } = await context.supabase.from("profiles").select("email").eq("id", context.userId).single();
    if (owner?.email.toLowerCase() !== "rickygftlauderdale@gmail.com") throw new Error("Only Coach Rick can restore templates.");
    const { default: seed } = await import("@/data/bbr-templates-v2-seed.json");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc("restore_bodybyrick_v2", { p_coach: context.userId, p_seed: seed as never });
    if (r.error) throw new Error("Couldn't restore the v2 library. No templates were changed.");
    const result = r.data as { exercisesAdded: number; programsAdded: number; programsArchived: number };
    return result;
  });
