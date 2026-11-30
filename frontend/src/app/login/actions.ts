"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { passwordProblem } from "@/lib/password";

const PROVIDERS = ["google", "github"] as const;

async function callbackUrl(next: string) {
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

function back(next: string, params: Record<string, string>): never {
  redirect(`/login?${new URLSearchParams({ next, ...params })}`);
}

function readCredentials(form: FormData, mode: "signin" | "signup") {
  const next = safeNext(form.get("next")?.toString());
  const fail = (error: string) => back(next, { mode, error });
  const email = form.get("email")?.toString().trim() ?? "";
  const password = form.get("password")?.toString() ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail("Enter a valid email address.");
  // Sign-in only checks length, so accounts created before the stricter rule can still sign in.
  const problem =
    mode === "signup"
      ? passwordProblem(password)
      : password.length < 8 || password.length > 72
        ? "Password must be 8–72 characters."
        : null;
  if (problem) fail(problem);
  return { next, email, password };
}

export async function signIn(form: FormData) {
  const { next, email, password } = readCredentials(form, "signin");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back(next, { error: "Email or password is incorrect. New here? Switch to Create account above." });
  redirect(next);
}

export async function signUp(form: FormData) {
  const { next, email, password } = readCredentials(form, "signup");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: await callbackUrl(next) },
  });
  if (error) back(next, { mode: "signup", error: error.message });
  if (!data.session) back(next, { message: "Check your email to confirm your account." });
  redirect(next);
}

export async function signInWithProvider(form: FormData) {
  const next = safeNext(form.get("next")?.toString());
  const provider = form.get("provider")?.toString() as (typeof PROVIDERS)[number];
  if (!PROVIDERS.includes(provider)) back(next, { error: "Unknown sign-in provider." });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: await callbackUrl(next) },
  });
  if (error || !data.url) back(next, { error: `Could not start ${provider} sign-in.` });
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
