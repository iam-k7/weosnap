import { asJson, callAgent } from "@/lib/agent";

// Spoken reply (Deepgram Aura-2), streamed back as MP3.
export async function POST(request: Request) {
  const { text } = await request.json().catch(() => ({ text: "" }));
  const res = await callAgent("/v1/tts", { text: String(text ?? "").slice(0, 300) });
  if (!res.ok) return asJson(res);
  return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
