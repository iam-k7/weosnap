import { asJson, callAgent } from "@/lib/agent";

// Short-lived Deepgram token for live transcription in the browser.
export async function POST() {
  return asJson(await callAgent("/v1/voice/token"));
}
