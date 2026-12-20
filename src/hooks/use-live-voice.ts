import { useCallback, useEffect, useRef, useState } from "react";
import { isCallErrorCode, type CallErrorCode } from "@/lib/coach-chat";

/**
 * Live "Talk to coach" call from the browser: microphone and speaker over WebRTC, with one control
 * WebSocket to this app's server. One call per explicit tap; a failed call is never retried by itself,
 * because every attempt opens a paid voice session.
 */
export type LiveEvent = {
  type: string;
  reason?: string;
  code?: unknown;
  error?: { message?: string };
  usage?: { seconds?: number };
  finalized?: boolean;
  transport?: { type?: string; sdp?: string };
  [key: string]: unknown;
};

type LiveState = {
  status: "idle" | "connecting" | "connected" | "stopping" | "closed";
  /** Why the call failed or ended, as a code the screen turns into friendly wording. */
  error: CallErrorCode | null;
  hasConnected: boolean;
  finalized: boolean | null;
  muted: boolean;
  playbackBlocked: boolean;
};

const initialState: LiveState = { status: "idle", error: null, hasConnected: false, finalized: null, muted: false, playbackBlocked: false };

export function useLiveVoice(
  options: {
    url?: string;
    /** The signed-in member's session token, sent to the server in the first message so it can check who is calling. */
    getToken: () => Promise<string | null>;
    onEvent?: (event: LiveEvent) => void | Promise<void>;
  },
) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const controller = useRef<ReturnType<typeof createLiveVoice> | null>(null);
  const mounted = useRef(false);
  const latest = useRef(options);
  const [call, setCall] = useState(initialState);

  useEffect(() => { latest.current = options; });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const voice = controller.current;
      controller.current = null;
      voice?.stop();
    };
  }, []);

  const start = useCallback(() => {
    if (!mounted.current || controller.current) return;
    const audio = audioRef.current;
    let endpoint: URL;
    try {
      if (!audio) throw new Error("Voice playback is not mounted");
      endpoint = new URL(latest.current.url ?? "/api/live", window.location.href);
      if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
      if (endpoint.protocol === "http:") endpoint.protocol = "ws:";
    } catch {
      setCall({ ...initialState, status: "closed", error: "start_failed" });
      return;
    }
    const voice = createLiveVoice({
      url: endpoint.href,
      audio,
      getToken: () => latest.current.getToken(),
      onEvent(event) {
        if (!mounted.current || controller.current !== voice) return;
        if (event.type === "app.connected") {
          setCall((previous) => ({ ...previous, status: "connected", hasConnected: true }));
        } else if (event.type === "app.stopping") {
          setCall((previous) => ({ ...previous, status: "stopping", playbackBlocked: false }));
        } else if (event.type === "app.closed") {
          controller.current = null;
          setCall((previous) => ({ ...previous, status: "closed", muted: false, playbackBlocked: false, finalized: event.finalized === true }));
        } else if (event.type === "app.playback.blocked" || event.type === "app.playback.resumed") {
          setCall((previous) => ({ ...previous, playbackBlocked: event.type === "app.playback.blocked" }));
        } else if (event.type === "app.error" || event.type === "gateway.error") {
          // The first reason is the real one; later errors are only the connection winding down.
          setCall((previous) => previous.error ? previous : { ...previous, error: isCallErrorCode(event.code) ? event.code : previous.hasConnected ? "lost" : "start_failed" });
        } else if (event.type === "app.coach.ended" && (event.reason === "daily_limit" || event.reason === "call_limit")) {
          const reason = event.reason;
          setCall((previous) => previous.error ? previous : { ...previous, error: reason });
        }
        try {
          void Promise.resolve(latest.current.onEvent?.(event)).catch(() => { console.error("Live UI event handler failed"); });
        } catch {
          console.error("Live UI event handler failed");
        }
      },
    });
    controller.current = voice;
    setCall({ ...initialState, status: "connecting" });
    void voice.start();
  }, []);

  const stop = useCallback(() => { controller.current?.stop(); }, []);
  const setMuted = useCallback((muted: boolean) => {
    if (controller.current?.setMuted(muted)) setCall((previous) => ({ ...previous, muted }));
  }, []);
  const resumePlayback = useCallback(() => { void controller.current?.resumePlayback(); }, []);

  return { ...call, audioRef, start, stop, setMuted, resumePlayback };
}

type LiveOptions = { url: string; audio: HTMLAudioElement; getToken: () => Promise<string | null>; onEvent: (event: LiveEvent) => void };

function createLiveVoice(options: LiveOptions) {
  let state: "idle" | "starting" | "active" | "stopping" | "closed" = "idle";
  let socket: WebSocket | undefined;
  let peer: RTCPeerConnection | undefined;
  let channel: RTCDataChannel | undefined;
  let microphone: MediaStream | undefined;
  let playback: MediaStream | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let cancelGathering: (() => void) | undefined;
  let lastAck = 0;
  let lastHeartbeat = 0;
  let answerReceived = false;
  let finalized = false;
  let muted = false;
  let connected = false;
  // Set when the server already told the member why the call is ending (time used up), so the hang-up is not reported as a fault.
  let expectedEnd = false;

  function starting() { return state === "starting"; }

  function send(event: object) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
  }

  function stopAudio() {
    microphone?.getTracks().forEach((track) => track.stop());
    if (playback && options.audio.srcObject === playback) {
      options.audio.pause();
      options.audio.srcObject = null;
    }
  }

  function release() {
    if (state === "closed") return;
    state = "closed";
    clearInterval(heartbeat);
    clearTimeout(deadline);
    cancelGathering?.();
    window.removeEventListener("pagehide", leave);
    document.removeEventListener("visibilitychange", hidden);
    stopAudio();
    channel?.close();
    peer?.close();
    socket?.close();
    options.onEvent({ type: "app.closed", finalized });
  }

  function stop() {
    if (state === "stopping" || state === "closed") return;
    state = "stopping";
    try {
      send({ type: "session.close" });
    } catch {
      return release();
    }
    stopAudio();
    cancelGathering?.();
    clearInterval(heartbeat);
    clearTimeout(deadline);
    deadline = setTimeout(release, 15_000);
    options.onEvent({ type: "app.stopping" });
    if (!socket || socket.readyState !== WebSocket.OPEN) release();
  }

  /**
   * Leaving the app, locking the phone or switching tabs ends the call and frees the microphone at once.
   * The owner asked for this on iPhone: nothing may keep listening after the member has left.
   */
  function leave() {
    if (state === "stopping" || state === "closed") return;
    options.onEvent({ type: "app.error", code: "left" });
    stop();
  }
  function hidden() { if (document.visibilityState === "hidden") leave(); }

  function setMuted(value: boolean) {
    if (state !== "starting" && state !== "active") return false;
    muted = value;
    microphone?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    return true;
  }

  async function resumePlayback() {
    if ((state !== "starting" && state !== "active") || !options.audio.srcObject) return;
    try {
      await options.audio.play();
      if (state === "starting" || state === "active") options.onEvent({ type: "app.playback.resumed" });
    } catch {
      if (state === "starting" || state === "active") options.onEvent({ type: "app.playback.blocked" });
    }
  }

  function fail(code: CallErrorCode) {
    if (state === "stopping" || state === "closed") return;
    options.onEvent({ type: "app.error", code });
    stop();
  }
  const dropped = (): CallErrorCode => connected ? "lost" : "start_failed";

  function reportUnexpectedClosure(reason?: string) {
    if (state === "stopping" || state === "closed" || expectedEnd) return;
    const codes: Record<string, CallErrorCode> = {
      startup_timeout: "start_failed",
      initial_heartbeat_timeout: "start_failed",
      heartbeat_timeout: "lost",
      gateway_shutdown: "lost",
      inactivity_timeout: "idle",
      duration_limit: "call_limit",
    };
    options.onEvent({ type: "app.error", code: codes[reason ?? ""] ?? dropped() });
  }

  function mediaReady() {
    return peer?.connectionState === "connected" && channel?.readyState === "open";
  }

  function pulse() {
    if (state !== "active") return;
    if (Date.now() - lastAck >= 5000) return fail("lost");
    if (Date.now() - lastHeartbeat >= 5000) return fail("lost");
    if (!mediaReady()) return;
    try {
      send({ type: "gateway.heartbeat" });
      lastHeartbeat = Date.now();
    } catch {
      fail("lost");
    }
  }

  function activate() {
    if (!answerReceived || !mediaReady()) return;
    if (starting()) {
      state = "active";
      connected = true;
      clearTimeout(deadline);
      lastAck = Date.now();
      lastHeartbeat = Date.now();
      heartbeat = setInterval(pulse, 1000);
      pulse();
      if (state !== "active") return;
      send({ type: "app.ready" });
      options.onEvent({ type: "app.connected" });
    } else pulse();
  }

  async function applyAnswer(event: LiveEvent) {
    if (!starting() || !peer) return;
    if (answerReceived || event.transport?.type !== "webrtc" || !event.transport.sdp) throw new Error("Invalid voice session answer");
    answerReceived = true;
    clearTimeout(deadline);
    deadline = setTimeout(() => fail("start_failed"), 12_000);
    await peer.setRemoteDescription({ type: "answer", sdp: event.transport.sdp });
    activate();
  }

  async function gatherCandidates(connection: RTCPeerConnection) {
    if (connection.iceGatheringState === "complete") return;
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => finish(new Error("Voice network setup timed out")), 10_000);
      function finish(error?: Error) {
        clearTimeout(timeout);
        connection.removeEventListener("icegatheringstatechange", changed);
        cancelGathering = undefined;
        if (error) reject(error);
        else resolve();
      }
      function changed() {
        if (connection.iceGatheringState === "complete") finish();
      }
      cancelGathering = () => finish(new Error("Call ended"));
      connection.addEventListener("icegatheringstatechange", changed);
      changed();
    });
  }

  async function start() {
    if (state !== "idle") return;
    state = "starting";
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined" || typeof WebSocket === "undefined") return fail("unsupported");
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    try {
      let stream: MediaStream;
      try {
        // Asked for straight from the tap, as iPhone requires.
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        return fail(name === "NotAllowedError" || name === "SecurityError" ? "mic_denied" : name === "NotReadableError" || name === "AbortError" ? "mic_busy" : "no_mic");
      }
      microphone = stream;
      if (!starting()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const connection = new RTCPeerConnection();
      peer = connection;
      for (const track of stream.getAudioTracks()) {
        track.enabled = !muted;
        track.addEventListener("ended", () => fail("lost"));
        connection.addTrack(track, stream);
      }
      connection.addEventListener("track", ({ track }) => {
        if (state === "stopping" || state === "closed") return;
        playback = new MediaStream([track]);
        options.audio.srcObject = playback;
        void resumePlayback();
      });
      connection.addEventListener("connectionstatechange", () => {
        if (connection.connectionState === "failed" || connection.connectionState === "closed") fail(dropped());
        else activate();
      });
      channel = connection.createDataChannel("oai-events");
      channel.addEventListener("open", activate);
      channel.addEventListener("message", ({ data }) => {
        try {
          const event: LiveEvent = JSON.parse(data);
          if (event.type === "session.started") activate();
        } catch {
          fail(dropped());
        }
      });
      channel.addEventListener("error", () => fail(dropped()));
      channel.addEventListener("close", () => fail(dropped()));
      await connection.setLocalDescription(await connection.createOffer());
      if (!starting()) return;
      await gatherCandidates(connection);
      if (!starting()) return;
      const sdp = connection.localDescription?.sdp;
      if (!sdp) throw new Error("Missing voice session offer");
      const token = await options.getToken().catch(() => null);
      if (!starting()) return;
      if (!token) return fail("signed_out");
      socket = new WebSocket(options.url);
      deadline = setTimeout(() => fail("start_failed"), 50_000);
      socket.onopen = () => {
        if (!starting()) return release();
        send({ type: "app.start", sdp, token });
      };
      socket.onmessage = ({ data }) => {
        try {
          const event: LiveEvent = JSON.parse(data);
          if (event.type === "gateway.session.created") {
            void applyAnswer(event).catch(() => fail("start_failed"));
          } else if (event.type === "session.started") {
            activate();
          } else if (event.type === "gateway.heartbeat.ack") {
            lastAck = Date.now();
          } else if (event.type === "app.coach.ended") {
            expectedEnd = true;
          } else if (event.type === "session.closed") {
            finalized = typeof event.usage?.seconds === "number" && Number.isFinite(event.usage.seconds) && event.usage.seconds >= 0;
            reportUnexpectedClosure(event.reason);
            options.onEvent(event);
            return release();
          } else if (event.type === "gateway.session.closing" || event.type === "gateway.error" || event.type === "app.error") {
            if (event.type === "gateway.session.closing") reportUnexpectedClosure(event.reason);
            options.onEvent(event);
            return stop();
          }
          options.onEvent(event);
        } catch {
          fail(dropped());
        }
      };
      socket.onerror = () => fail(dropped());
      socket.onclose = () => {
        if (state !== "stopping" && state !== "closed" && !expectedEnd) options.onEvent({ type: "app.error", code: dropped() });
        release();
      };
    } catch {
      fail("start_failed");
    }
  }

  return { start, stop, setMuted, resumePlayback };
}
