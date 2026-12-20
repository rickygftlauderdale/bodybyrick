import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brain, Check, Mic, MicOff, Phone, PhoneOff, Send, Sparkles, Square, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/AppShell";
import { fmtDate, useMe } from "@/lib/me";
import { coachChat, confirmCoachAction, getCoachChat } from "@/lib/coach-chat.functions";
import { LIVE_CALL_MAX_SECONDS, MAX_MESSAGE_CHARS, callMessages, memoryLabels, type ChatMessage, type CoachCard, type CoachChatState, type CoachUsage, type DaySummary } from "@/lib/coach-chat";
import { supabase } from "@/integrations/supabase/client";
import { useLiveVoice, type LiveEvent } from "@/hooks/use-live-voice";
import { fromKg, roundWeight, toKg, type WeightUnit } from "@/lib/units";
import { useReadAloud, useVoiceNote } from "./CoachVoice";

const n = (v: number | null) => v === null ? "–" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.abs(v));
const cells = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Total carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
] as const;

/** Today at a glance: what is left against the member's targets. Carbs are total carbs. */
export function TodayStrip({ today }: { today: DaySummary }) {
  return <section aria-label="Today" className="home-card mb-4 p-3">
    <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span>Today</span><span>{fmtDate(today.date)}</span></div>
    <dl className="grid grid-cols-4 gap-2 text-center">
      {cells.map(c => {
        const left = today.remaining[c.key], target = today.targets[c.key], eaten = today.totals[c.key];
        return <div key={c.key} className="home-stat min-w-0 px-1 py-2">
          <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{c.label}</dt>
          <dd className="font-display text-xl font-bold tabular-nums">{target === null ? n(eaten) : n(left)}{c.unit}</dd>
          <dd className="text-[10px] text-muted-foreground">{target === null ? "eaten · no target" : left === null ? "incomplete" : left < 0 ? "over" : "left"}</dd>
        </div>;
      })}
    </dl>
  </section>;
}

const macros = (r: { calories: number | null; protein: number | null; carbs: number | null; fat: number | null }) => `${n(r.calories)} cal · ${n(r.protein)}g protein · ${n(r.carbs)}g total carbs · ${n(r.fat)}g fat`;
const sum = (rows: { calories: number | null; protein: number | null; carbs: number | null; fat: number | null }[], k: "calories" | "protein" | "carbs" | "fat") => rows.some(r => r[k] === null) ? null : rows.reduce((s, r) => s + (r[k] ?? 0), 0);

export function CoachCardView({ card, unit, busy, onDecide }: { card: CoachCard; unit: WeightUnit; busy: boolean; onDecide: (accept: boolean) => void }) {
  const title = card.kind === "food_log" ? `Log to ${card.meal} · ${fmtDate(card.date)}`
    : card.kind === "food_edit" ? `Change ${card.name}`
    : card.kind === "food_delete" ? `Delete ${card.name}?`
    : card.kind === "workout_log" ? `Log workout · ${fmtDate(card.date)}`
    : card.kind === "workout_plan" ? `Schedule workout · ${fmtDate(card.date)}`
    : card.kind === "memory" ? (card.removed ? "Forgotten" : "Saved to memory")
    : "Profile updated";
  return <article aria-label={title} className="home-card mt-2 p-3 text-sm">
    <h3 className="mb-2 font-display text-base font-bold uppercase tracking-wide">{title}</h3>
    {card.kind === "food_log" && <>
      <ul className="divide-y divide-border">
        {card.rows.map((r, i) => <li key={i} className="py-2">
          <p className="font-semibold">{r.label} <span className="font-normal text-muted-foreground">· {r.amount} {r.food.source === "Custom" && r.food.servingDescription ? r.food.servingDescription : r.unit}</span></p>
          <p className="text-xs text-muted-foreground">{macros(r)}{r.memberEstimate ? " · your estimate" : r.food.source === "Custom" ? " · your numbers" : ""}</p>
          {r.check && <p className="mt-1 rounded-md border border-primary/60 bg-primary/10 px-2 py-1 text-xs"><strong className="font-semibold uppercase tracking-wide text-primary">Check this match</strong> · You said “{r.said}”. {r.check}</p>}
        </li>)}
      </ul>
      {card.rows.length > 1 && <p className="mt-2 border-t border-border pt-2 text-xs font-semibold">Total: {macros({ calories: sum(card.rows, "calories"), protein: sum(card.rows, "protein"), carbs: sum(card.rows, "carbs"), fat: sum(card.rows, "fat") })}</p>}
      {card.status === "pending" && card.rows.some(r => r.check) && <p role="note" className="mt-2 text-xs font-semibold text-primary">{card.rows.filter(r => r.check).length === 1 ? "1 item is" : `${card.rows.filter(r => r.check).length} items are`} a closest match, not an exact one. Check before you confirm, or cancel and give a barcode or the label numbers.</p>}
      {card.unresolved.map((u, i) => <p key={i} className="mt-2 text-xs text-muted-foreground">Not added: {u.name}</p>)}
    </>}
    {card.kind === "food_edit" && <p>{card.before} → <strong>{card.after}</strong>{card.calories !== null && <span className="text-muted-foreground"> · {n(card.calories)} cal</span>}<span className="block text-xs text-muted-foreground">{card.meal} · {fmtDate(card.date)}</span></p>}
    {card.kind === "food_delete" && <p>{card.portion}{card.calories !== null && ` · ${n(card.calories)} cal`}<span className="block text-xs text-muted-foreground">{card.meal} · {fmtDate(card.date)}</span></p>}
    {card.kind === "workout_log" && <>
      <p className="font-semibold">{card.name}</p>
      <ul className="mt-1 space-y-1 text-xs text-muted-foreground">{card.exercises.map((e, i) => <li key={i}><span className="font-semibold text-foreground">{e.name}</span> — {e.sets.map(s => `${s.reps}${s.weight_lb === null ? "" : ` × ${roundWeight(fromKg(toKg(s.weight_lb, "lb"), unit))} ${unit}`}`).join(", ")}</li>)}</ul>
      {card.notes && <p className="mt-1 text-xs text-muted-foreground">{card.notes}</p>}
    </>}
    {card.kind === "workout_plan" && <>
      <p className="font-semibold">{card.name}</p>
      <ul className="mt-1 space-y-1 text-xs text-muted-foreground">{card.exercises.map((e, i) => <li key={i}><span className="font-semibold text-foreground">{e.group} · {e.name}</span> — {e.target}{e.notes ? ` · ${e.notes}` : ""}</li>)}</ul>
      {card.sameDay.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Already on that day (stays as is): {card.sameDay.join(", ")}</p>}
    </>}
    {card.kind === "memory" && <p><span className="text-xs font-semibold uppercase text-primary">{memoryLabels[card.category]}</span><span className={card.removed ? "block text-muted-foreground line-through" : "block"}>{card.content}</span></p>}
    {card.kind === "profile" && <ul className="space-y-1">{card.changes.map((c, i) => <li key={i}><span className="text-muted-foreground">{c.label}:</span> {c.value}</li>)}</ul>}
    {card.error && <p role="alert" className="mt-2 text-xs text-destructive">{card.error}</p>}
    {card.status === "pending" && <div className="mt-3 grid grid-cols-2 gap-2">
      <Button size="sm" variant={card.kind === "food_delete" ? "destructive" : "volt"} disabled={busy} onClick={() => onDecide(true)}><Check /> {card.kind === "food_delete" ? "Delete" : "Confirm"}</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecide(false)}><X /> Cancel</Button>
    </div>}
    {card.status === "saving" && <p className="mt-2 text-xs text-muted-foreground">Saving…</p>}
    {card.status === "confirmed" && <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary"><Check className="h-4 w-4" /> {card.kind === "food_delete" ? "Deleted" : "Saved"}</p>}
    {card.status === "cancelled" && <p className="mt-2 text-xs text-muted-foreground">Cancelled — nothing was saved.</p>}
    {(card.kind === "memory" || card.kind === "profile") && <Link to="/client/coach-memory" className="mt-2 inline-block text-xs font-semibold text-primary underline">See what my coach remembers</Link>}
  </article>;
}

/** The member's session token for the call's first message. Refreshed first when it would run out during a call. */
async function callToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return null;
  if ((session.expires_at ?? 0) * 1000 - Date.now() > (LIVE_CALL_MAX_SECONDS + 300) * 1000) return session.access_token;
  const fresh = await supabase.auth.refreshSession();
  return fresh.data.session?.access_token ?? session.access_token;
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
type Caption = { role: "user" | "assistant"; text: string };

const starters = ["What do I have left today?", "Log my breakfast", "Plan a workout for tomorrow"];

export function CoachChat() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const load = useServerFn(getCoachChat), send = useServerFn(coachChat), decide = useServerFn(confirmCoachAction);
  const key = ["coach-chat", me?.id];
  const chat = useQuery({ queryKey: key, enabled: !!me, queryFn: () => load() });
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  // True while the box holds a voice-note transcript, so the coach reads it with the meal scan's food parser.
  const [dictated, setDictated] = useState(false);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const aloud = useReadAloud(setNotice);
  const voice = useVoiceNote({
    onTranscript: t => { setNotice(null); setDictated(true); setText(old => `${old.trim() ? `${old.trim()} ` : ""}${t}`.slice(0, MAX_MESSAGE_CHARS)); box.current?.focus(); },
    onError: setNotice,
    onUsage: v => qc.setQueryData<CoachChatState>(key, old => old && ({ ...old, voice: v })),
  });
  const sending = useMutation({
    mutationFn: (v: { message: string; voice: boolean }) => send({ data: v.voice ? v : { message: v.message } }),
    onSuccess: r => {
      if (r.ok) {
        setNotice(null); qc.setQueryData<CoachChatState>(key, old => old && ({ ...old, messages: [...old.messages, ...r.messages], today: r.today, usage: r.usage }));
        const reply = r.messages.at(-1);
        if (reply?.role === "assistant") void aloud.read(reply.id);
      }
      else { setNotice(r.message); void qc.invalidateQueries({ queryKey: key }); }
    },
    onError: () => { setNotice("The AI coach couldn't be reached. Check your connection and try again."); void qc.invalidateQueries({ queryKey: key }); },
  });
  const deciding = useMutation({
    mutationFn: (v: { messageId: string; cardId: string; accept: boolean }) => decide({ data: v }),
    onSuccess: (r, v) => {
      qc.setQueryData<CoachChatState>(key, old => old && ({ ...old, today: r.today, messages: old.messages.map(m => m.id === v.messageId ? { ...m, cards: r.cards } : m) }));
      // Diary, home and training screens read the same data the card just changed.
      if (v.accept) void qc.invalidateQueries({ predicate: q => q.queryKey[0] !== "coach-chat" && q.queryKey[0] !== "me" });
    },
    onError: () => setNotice("That couldn't be saved. Try again."),
  });
  // Live call: captions being spoken right now. Each finished turn arrives from the server as a saved chat message.
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [callSeconds, setCallSeconds] = useState(0);
  const [working, setWorking] = useState(false);
  const onCallEvent = useCallback((e: LiveEvent) => {
    if (e.type === "session.input_transcript.delta" || e.type === "session.output_transcript.delta") {
      const role = e.type === "session.input_transcript.delta" ? "user" : "assistant", delta = e["delta"];
      if (typeof delta !== "string" || !delta.trim()) return;
      setCaptions(old => { const last = old.at(-1); return last?.role === role ? [...old.slice(0, -1), { role, text: last.text + delta }] : [...old, { role, text: delta }]; });
    } else if (e.type === "app.coach.message") {
      const message = e["message"] as ChatMessage | undefined;
      if (!message?.id) return;
      qc.setQueryData<CoachChatState>(key, old => old && !old.messages.some(m => m.id === message.id) ? { ...old, messages: [...old.messages, message] } : old);
      if (e["caption"] === true) setCaptions(old => old.slice(1));
    } else if (e.type === "app.coach.usage" || e.type === "app.error") {
      const live = e["live"] as CoachUsage | undefined;
      if (live && typeof live.used === "number" && typeof live.limit === "number") qc.setQueryData<CoachChatState>(key, old => old && ({ ...old, live }));
    } else if (e.type === "app.delegation.pending" || e.type === "app.delegation.done") setWorking(e.type === "app.delegation.pending");
    else if (e.type === "app.closed") {
      setCaptions([]); setWorking(false);
      // The last words of a call are saved as it hangs up, so the history is read again now and once more shortly after.
      void qc.invalidateQueries({ queryKey: key });
      setTimeout(() => { void qc.invalidateQueries({ queryKey: key }); }, 2500);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, me?.id]);
  const call = useLiveVoice({ getToken: callToken, onEvent: onCallEvent });
  const onCall = call.status === "connecting" || call.status === "connected" || call.status === "stopping";
  useEffect(() => {
    if (call.status !== "connected") return;
    const from = Date.now();
    setCallSeconds(0);
    const timer = setInterval(() => setCallSeconds(Math.floor((Date.now() - from) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [call.status]);
  const messages: ChatMessage[] = chat.data?.messages ?? [];
  useEffect(() => { if (end.current) window.scrollTo({ top: document.documentElement.scrollHeight }); }, [messages.length, sending.isPending, captions.length]);
  // Grow the box with its text so a whole voice-note transcript can be read before sending.
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${b.scrollHeight}px`; } }, [text, voice.stage]);
  function submit(value = text, fromVoice = dictated) {
    const message = value.trim();
    if (!message || sending.isPending) return;
    aloud.prime(); setText(""); setDictated(false); setNotice(null); sending.mutate({ message, voice: fromVoice });
  }
  if (!me || chat.isLoading) return <Loading />;
  if (chat.isError || !chat.data) return <p role="alert" className="py-8 text-center text-sm text-muted-foreground">The AI coach couldn't load. Pull to refresh or try again shortly.</p>;
  const { usage, today } = chat.data, voiceUse = chat.data.voice, live = chat.data.live;
  const capped = usage.used >= usage.limit, voiceCapped = voiceUse.used >= voiceUse.limit, liveCapped = live.used >= live.limit;
  const callMinutes = Math.round(live.limit / 60), callLeft = Math.max(0, Math.ceil((live.limit - live.used) / 60));
  function startCall() {
    setNotice(null); setCaptions([]); setCallSeconds(0); aloud.stop();
    // Started straight from the tap so the phone allows the microphone and the coach's voice.
    call.start();
  }
  return <div>
    <TodayStrip today={today} />
    <div className="mb-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-1"><Sparkles className="h-4 w-4 text-primary" /> AI coach · not medical advice</span>
      <Link to="/client/coach-memory" className="flex items-center gap-1 font-semibold text-primary"><Brain className="h-4 w-4" /> What my coach remembers</Link>
    </div>
    <ol aria-label="Conversation" className="space-y-3">
      {messages.length === 0 && !sending.isPending && <li className="home-card p-4 text-sm">
        <p className="font-display text-lg font-bold uppercase">Hey {me.name.split(" ")[0]} — I'm your AI coach.</p>
        <p className="mt-1 text-muted-foreground">Tell me what you ate or trained and I'll get it ready to log. You confirm before anything is saved.</p>
        <div className="mt-3 flex flex-wrap gap-2">{starters.map(s => <Button key={s} size="sm" variant="outline" onClick={() => submit(s, false)}>{s}</Button>)}</div>
      </li>}
      {messages.map(m => <li key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
        {m.role === "user"
          ? <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground">{m.content}</p>
          : <div className="max-w-[92%]">
              <p className="whitespace-pre-wrap break-words rounded-2xl rounded-bl-sm border bg-card px-3 py-2 text-sm">{m.content}</p>
              {m.cards.map(c => <CoachCardView key={c.id} card={c} unit={me.unit} busy={deciding.isPending} onDecide={accept => deciding.mutate({ messageId: m.id, cardId: c.id, accept })} />)}
            </div>}
      </li>)}
      {sending.isPending && <>
        <li className="flex justify-end"><p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground opacity-70">{sending.variables.message}</p></li>
        <li role="status" className="text-sm text-muted-foreground">Coach is thinking…</li>
      </>}
    </ol>
    {notice && <p role="alert" className="mt-3 rounded-lg border border-destructive/50 p-3 text-sm">{notice}</p>}
    {!notice && call.error && <p role="alert" className="mt-3 rounded-lg border border-destructive/50 p-3 text-sm">{callMessages(callMinutes)[call.error]}</p>}
    {/* The coach's voice plays through this element; it stays mounted for the whole call. */}
    <audio ref={call.audioRef} autoPlay playsInline className="hidden" />
    <div ref={end} className="h-4" />
    <form className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 mt-2 rounded-2xl border bg-card p-2" onSubmit={e => { e.preventDefault(); submit(); }}>
      {onCall
        ? <section aria-label="Live call with your coach" className="mb-2 rounded-xl border border-primary/60 bg-primary/10 p-2">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <p role="status" className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <span className={`h-3 w-3 shrink-0 rounded-full ${call.status === "connected" ? "animate-pulse bg-primary" : "bg-muted-foreground"}`} aria-hidden />
                <span className="truncate">{call.status === "connecting" ? "Calling your coach…" : call.status === "stopping" ? "Ending call…" : `On a call · ${clock(callSeconds)}`}</span>
              </p>
              <div className="flex shrink-0 gap-2">
                {call.status === "connected" && <Button type="button" size="sm" variant="outline" aria-pressed={call.muted} onClick={() => call.setMuted(!call.muted)}>{call.muted ? <MicOff /> : <Mic />} {call.muted ? "Unmute" : "Mute"}</Button>}
                <Button type="button" size="sm" variant="destructive" disabled={call.status === "stopping"} onClick={call.stop}><PhoneOff /> End call</Button>
              </div>
            </div>
            {call.playbackBlocked && <Button type="button" size="sm" variant="volt" className="mt-2 w-full" onClick={call.resumePlayback}><Volume2 /> Tap to hear your coach</Button>}
            <div aria-label="Live captions" aria-live="polite" className="mt-2 space-y-1 text-sm">
              {captions.slice(-2).map((c, i) => <p key={i} className="break-words"><span className="font-semibold text-primary">{c.role === "user" ? "You" : "Coach"}:</span> {c.text.trim()}</p>)}
              {working && <p className="text-xs text-muted-foreground">Coach is checking your app…</p>}
              {call.status === "connected" && !captions.length && !working && <p className="text-xs text-muted-foreground">{call.muted ? "You're muted." : "Just talk — your coach is listening. You can interrupt any time."}</p>}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">Nothing is saved until you tap Confirm on a card. Calls end after {LIVE_CALL_MAX_SECONDS / 60} minutes or when you leave the app.</p>
          </section>
        : <Button type="button" variant="outline" className="mb-2 w-full" disabled={liveCapped || voice.stage !== "idle"} onClick={startCall}><Phone /> {liveCapped ? "Talk to coach · today's call time is used" : "Talk to coach"}</Button>}
      {voice.stage === "recording"
        ? <div className="flex items-center justify-between gap-2 px-2 py-1">
            <p role="status" className="flex items-center gap-2 text-sm font-semibold"><span className="h-3 w-3 animate-pulse rounded-full bg-destructive" aria-hidden />Recording 0:{String(voice.seconds).padStart(2, "0")}</p>
            <div className="flex shrink-0 gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={voice.cancel}>Cancel</Button>
              <Button type="button" size="sm" variant="volt" onClick={voice.stop} aria-label="Stop recording"><Square /> Done</Button>
            </div>
          </div>
        : <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
            <textarea ref={box} aria-label="Message your AI coach" rows={1} maxLength={MAX_MESSAGE_CHARS} value={text} disabled={capped} placeholder={capped ? "Daily limit reached" : "Ask or log anything…"} onChange={e => { setText(e.target.value); if (!e.target.value.trim()) setDictated(false); }} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} className="max-h-32 min-h-10 w-full resize-none bg-transparent px-2 py-2 text-base outline-hidden placeholder:text-muted-foreground" />
            <Button type="button" size="icon" variant="outline" disabled={capped || voiceCapped || voice.stage !== "idle" || sending.isPending || onCall} onClick={() => { setNotice(null); void voice.start(); }} aria-label="Record a voice note"><Mic /></Button>
            <Button type="submit" size="icon" variant="volt" disabled={capped || sending.isPending || voice.stage !== "idle" || !text.trim()} aria-label="Send message"><Send /></Button>
          </div>}
      {voice.stage === "transcribing" && <p role="status" className="px-2 pt-1 text-xs text-muted-foreground">Turning your voice note into text…</p>}
      {voice.stage === "recording" && <p className="px-2 text-[11px] text-muted-foreground">Say what you ate or trained. Stops by itself after 30 seconds.</p>}
      {dictated && voice.stage === "idle" && <p className="px-2 pt-1 text-[11px] text-muted-foreground">From your voice note — check it and edit before you send.</p>}
      <div className="flex items-center justify-between gap-2 px-2 pt-1 text-[11px] text-muted-foreground">
        <p className="min-w-0">{usage.used} of {usage.limit} messages today · {voiceCapped ? "voice notes used up for today" : `${voiceUse.used} of ${voiceUse.limit} voice notes`} · {callLeft} of {callMinutes} call min left</p>
        <button type="button" role="switch" aria-checked={aloud.on} onClick={aloud.toggle} className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 font-semibold ${aloud.on ? "border-primary text-primary" : ""}`}>{aloud.on ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />} Read replies aloud</button>
      </div>
    </form>
  </div>;
}
