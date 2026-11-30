"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { WeoMark, type WeoState } from "@/components/brand/weo-mark";
import { setTheme } from "@/components/app/theme-toggle";
import { deleteChat, renameChat } from "@/app/(app)/actions";

type Intent = { intent: string; params: Record<string, unknown>; confidence: number; needs_confirmation: boolean };
type Stage = { stage: string; ms: number } & Record<string, unknown>;
type Result = { raw: string; normalized: string; intent: Intent | null; status: string; reply: string; stages: Stage[] };
type Pending = { intent: Intent; chatId: string | null };
type Session = { ws: WebSocket | null; closed?: Promise<unknown>; rec: MediaRecorder; stream: MediaStream; queue: Blob[]; finals: string[]; live: string };

const CHAT_PATH = /^\/c\/([0-9a-f-]{36})$/i;
const since = (t: number) => Math.round(performance.now() - t);

/** Push-to-talk voice commands: live transcript (Deepgram) -> pipeline (backend) -> action -> spoken reply. */
export function VoiceBar() {
  const router = useRouter();
  const chatId = usePathname().match(CHAT_PATH)?.[1] ?? null;

  const [weo, setWeo] = useState<WeoState>("idle");
  const [text, setText] = useState(""); // live transcript, then the reply
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [typing, setTyping] = useState(false);
  const [debug, setDebug] = useState(false);

  const pending = useRef<Pending | null>(null);
  const recent = useRef<string[]>([]);
  const session = useRef<Session | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  function stopSpeaking() {
    audio.current?.pause();
    audio.current = null;
  }

  async function startListening() {
    stopSpeaking(); // barge-in: talking over the reply stops it
    setError(null);
    setResult(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Microphone is blocked. Allow it in your browser's site settings, or type your command.");
      setTyping(true);
      return;
    }

    // Record right away and hold the audio until the socket is open, so the first words aren't lost.
    const s: Session = { ws: null, rec: new MediaRecorder(stream), stream, queue: [], finals: [], live: "" };
    session.current = s;
    s.rec.ondataavailable = (e) => {
      if (!e.data.size) return;
      if (s.ws?.readyState === WebSocket.OPEN) s.ws.send(e.data);
      else s.queue.push(e.data);
    };
    s.rec.start(250);
    setText("");
    setWeo("listening");

    const res = await fetch("/api/voice/token", { method: "POST" });
    const tok = await res.json().catch(() => ({}));
    if (!res.ok) {
      endSession(s);
      setWeo("idle");
      setError(tok.error ?? "Voice is unavailable right now. Type your command instead.");
      setTyping(true);
      return;
    }

    const params = new URLSearchParams({ model: tok.model, language: "multi", interim_results: "true", smart_format: "true" });
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ["bearer", tok.access_token]);
    s.ws = ws;
    s.closed = new Promise((r) => ws.addEventListener("close", r, { once: true }));
    // If Deepgram ends the stream while we're still listening (network drop, ~10 s without audio), finish with
    // what we have instead of waiting for a stop tap that can no longer flush anything.
    ws.addEventListener("close", () => session.current === s && stopListening(), { once: true });
    ws.onopen = () => s.queue.splice(0).forEach((b) => ws.send(b));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type !== "Results") return;
      const said: string = m.channel?.alternatives?.[0]?.transcript ?? "";
      if (m.is_final && said) s.finals.push(said);
      s.live = [...s.finals, m.is_final ? "" : said].join(" ").trim();
      setText(s.live);
    };
    ws.onerror = () => {
      setError("Couldn't reach the speech service. Type your command instead.");
      endSession(s);
      setWeo("idle");
      setTyping(true);
    };
  }

  function endSession(s: Session) {
    if (s.rec.state === "recording") s.rec.stop();
    s.stream.getTracks().forEach((t) => t.stop());
    if (session.current === s) session.current = null;
  }

  async function stopListening() {
    const s = session.current;
    if (!s?.ws) return; // still fetching the token: the tap is ignored, recording continues
    const ws = s.ws;
    const t = performance.now();
    endSession(s);
    // If the socket is still connecting, wait for it so the held audio is sent first (max 3 s).
    if (ws.readyState === WebSocket.CONNECTING)
      await new Promise((r) => {
        ws.addEventListener("open", r, { once: true });
        setTimeout(r, 3000);
      });
    // The recorder's last chunk arrives after stop(); give it a moment, then ask Deepgram to flush (max 2 s).
    await new Promise((r) => setTimeout(r, 300));
    // Deepgram sends the last final results, then closes (usually within ~0.5 s).
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "CloseStream" }));
    await Promise.race([s.closed, new Promise((r) => setTimeout(r, 3000))]);
    ws.close();
    const transcript = s.finals.join(" ").trim() || s.live;
    if (!transcript) {
      setWeo("idle");
      setError("I didn't hear anything. Try again, a little closer to the mic.");
      return;
    }
    await submit(transcript, { stage: "capture (stt flush)", ms: since(t) });
  }

  async function submit(transcript: string, captureStage?: Stage) {
    setWeo("thinking");
    setText(transcript);
    setError(null);
    const t = performance.now();
    const res = await fetch("/api/voice/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript,
        chatId,
        context: { pending_intent: pending.current?.intent.intent ?? null, recent: recent.current },
      }),
    });
    const r: Result & { error?: string } = await res.json().catch(() => ({ error: "Something went wrong." }));
    if (!res.ok) {
      setWeo("idle");
      setError(r.error ?? "Something went wrong.");
      return;
    }
    const roundTrip = { stage: "pipeline (round trip)", ms: since(t) };
    recent.current = [...recent.current, r.normalized].slice(-5);

    const te = performance.now();
    const reply = await execute(r);
    const stages = [...(captureStage ? [captureStage] : []), ...r.stages, roundTrip, { stage: "execute", ms: since(te) }];
    setResult({ ...r, reply, stages });
    setText(reply);
    await speak(reply, (ms) => setResult((prev) => prev && { ...prev, stages: [...prev.stages, { stage: "speak (tts)", ms }] }));
  }

  /** Run the validated intent. Returns the reply to show and speak. */
  async function execute(r: Result): Promise<string> {
    const it = r.intent;
    if (!it) return r.reply;
    if (it.intent === "confirm") {
      const p = pending.current;
      pending.current = null;
      return p ? ((await run(p.intent, p.chatId)) ?? r.reply) : r.reply;
    }
    if (it.intent === "cancel") {
      pending.current = null;
      return r.reply;
    }
    if (r.status === "needs_confirmation") {
      pending.current = { intent: it, chatId };
      return r.reply;
    }
    if (r.status !== "ok") return r.reply;
    return (await run(it, chatId)) ?? r.reply;
  }

  /** The actions that exist today. Returns a reply override, or null to keep the pipeline's reply. */
  async function run(it: Intent, forChat: string | null): Promise<string | null> {
    switch (it.intent) {
      case "new_photo":
        router.push("/");
        return null;
      case "set_theme":
        setTheme(it.params.mode === "dark" ? "dark" : "light");
        return null;
      case "rename_chat": {
        if (!forChat) return "Open a chat first, then rename it.";
        const { error } = await renameChat(forChat, String(it.params.title ?? ""));
        return error ?? null;
      }
      case "delete_chat": {
        if (!forChat) return "Open a chat first.";
        const { error } = await deleteChat(forChat);
        if (error) return error;
        router.push("/");
        return "Deleted.";
      }
      default:
        return null;
    }
  }

  async function speak(reply: string, onTiming: (ms: number) => void) {
    const t = performance.now();
    const res = await fetch("/api/voice/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: reply }),
    });
    onTiming(since(t));
    if (!res.ok) return setWeo("idle"); // the reply stays on screen
    const url = URL.createObjectURL(await res.blob());
    const a = new Audio(url);
    audio.current = a;
    const done = () => {
      URL.revokeObjectURL(url);
      if (audio.current === a) audio.current = null;
      setWeo("idle");
    };
    a.onended = done;
    a.onpause = done;
    setWeo("speaking");
    await a.play().catch(done);
  }

  const listening = weo === "listening";
  const busy = weo === "thinking";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3 md:pl-72">
      <div className="pointer-events-auto w-full max-w-2xl space-y-2">
        {debug && result && (
          <div className="max-h-64 overflow-auto rounded-2xl border border-border bg-background p-3 font-mono text-xs shadow-lg">
            <p className="mb-2 text-muted">
              raw: {result.raw}
              <br />
              normalized: {result.normalized}
              <br />
              status: {result.status}
            </p>
            <table className="w-full">
              <tbody>
                {result.stages.map((s, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="py-1 pr-2">{s.stage}</td>
                    <td className="py-1 pr-2 text-right">{s.ms} ms</td>
                    <td className="py-1 text-muted">
                      {Object.entries(s)
                        .filter(([k, v]) => k !== "stage" && k !== "ms" && v != null)
                        .map(([k, v]) => `${k}=${v}`)
                        .join(" ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <pre className="mt-2 whitespace-pre-wrap">{JSON.stringify(result.intent, null, 2)}</pre>
          </div>
        )}

        <div className="flex items-center gap-3 rounded-3xl border border-border bg-background/95 p-2 pl-3 shadow-lg backdrop-blur">
          <WeoMark state={weo} size={40} label="WeoSnap voice" />

          <div className="min-w-0 flex-1">
            {typing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget).get("cmd")?.toString().trim();
                  if (v) submit(v);
                  e.currentTarget.reset();
                }}
              >
                <input
                  name="cmd"
                  autoFocus
                  maxLength={500}
                  placeholder="Type a command, e.g. dark mode"
                  aria-label="Type a command"
                  className="min-h-9 w-full bg-transparent text-sm outline-none"
                />
                {text && (
                  <p aria-live="polite" className="truncate text-xs text-muted">
                    {text}
                  </p>
                )}
              </form>
            ) : (
              <p aria-live="polite" className={`truncate text-sm ${text ? "" : "text-muted"}`}>
                {text ||
                  (listening
                    ? "Listening…"
                    : "Tap the mic and speak. Audio goes to our speech service only while listening; it isn't stored.")}
              </p>
            )}
            {error && (
              <p role="alert" className="truncate text-xs text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDebug((d) => !d)}
            aria-pressed={debug}
            className="hidden min-h-11 rounded-full px-3 text-xs font-semibold text-muted hover:text-foreground sm:block"
          >
            Debug
          </button>
          <button
            type="button"
            onClick={() => setTyping((t) => !t)}
            aria-pressed={typing}
            aria-label={typing ? "Use voice" : "Type a command"}
            className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface hover:text-foreground"
          >
            {typing ? "🎙" : "⌨"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => (listening ? stopListening() : startListening())}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Start listening"}
            className={`grid size-14 place-items-center rounded-full text-background transition disabled:opacity-50 ${
              listening ? "bg-red-500" : "bg-foreground hover:opacity-90"
            }`}
          >
            {listening ? (
              <span className="size-4 rounded-sm bg-current" />
            ) : (
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
