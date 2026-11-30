import "server-only";
import { getUser } from "@/lib/supabase/server";

const fail = (status: number, error: string) => Response.json({ error }, { status });

/** POST to the backend (AGENT_API_URL) as the signed-in user. Returns the backend response or a ready error. */
export async function callAgent(path: string, body: unknown = {}): Promise<Response> {
  const { supabase, user } = await getUser();
  if (!user) return fail(401, "Please sign in again.");
  const base = process.env.AGENT_API_URL;
  if (!base) return fail(503, "Voice isn't set up on this server yet.");

  // getUser() verified the user above; getSession() only supplies the token the backend verifies again.
  const { data } = await supabase.auth.getSession();
  try {
    return await fetch(`${base}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return fail(502, "The voice service is unreachable. Try again, or type it.");
  }
}

/** Turn a backend error ({detail}) into the app's shape ({error}); pass JSON through otherwise. */
export async function asJson(res: Response): Promise<Response> {
  const json = await res.json().catch(() => ({}));
  if (res.ok) return Response.json(json);
  return fail(res.status, json.error ?? (typeof json.detail === "string" ? json.detail : "Something went wrong."));
}
