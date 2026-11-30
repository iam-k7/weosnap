import { asJson, callAgent } from "@/lib/agent";
import { getUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// messages.status allows pending/done/rejected/failed (DATABASE.md).
const MESSAGE_STATUS: Record<string, string> = { needs_confirmation: "pending", rejected: "rejected" };

// Runs the voice pipeline on a final transcript, then saves the turn to the chat (if one is open).
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.transcript !== "string") return Response.json({ error: "No transcript." }, { status: 400 });

  const res = await callAgent("/v1/command", { transcript: body.transcript, context: body.context ?? {} });
  if (!res.ok) return asJson(res);
  const result = await res.json();

  const chatId = typeof body.chatId === "string" && UUID.test(body.chatId) ? body.chatId : null;
  if (chatId) {
    // RLS and the (chat_id, user_id) foreign key keep this to the signed-in user's own chat.
    const { supabase, user } = await getUser();
    const { error } = await supabase.from("messages").insert([
      {
        chat_id: chatId,
        user_id: user!.id,
        role: "user",
        raw_transcript: result.raw,
        normalized_transcript: result.normalized,
        intent: result.intent,
        status: MESSAGE_STATUS[result.status] ?? "done",
      },
      { chat_id: chatId, user_id: user!.id, role: "assistant", raw_transcript: result.reply, status: "done" },
    ]);
    // Saving history must not block the command itself.
    if (error) console.warn("voice: could not save messages", error.code);
  }
  return Response.json(result);
}
