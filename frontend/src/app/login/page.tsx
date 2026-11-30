import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WeoMark } from "@/components/brand/weo-mark";
import { Wordmark } from "@/components/brand/wordmark";
import { getUser } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { PASSWORD_HINT } from "@/lib/password";
import { signIn, signInWithProvider, signUp } from "./actions";

export const metadata: Metadata = { title: "Sign in · WeoSnap" };

const field =
  "min-h-12 w-full rounded-xl border border-border bg-background px-4 text-base outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="grid flex-1 md:grid-cols-2">
      <section className="hidden flex-col items-center justify-center gap-8 bg-surface p-12 md:flex">
        <WeoMark size={200} />
        <p className="max-w-xs text-center text-2xl font-semibold tracking-tight">
          Say <span className="text-accent">“Hey Weo”</span> and edit any photo with your voice.
        </p>
      </section>

      <section className="flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-2">
            <Wordmark size={36} />
            <h1 className="pt-4 text-2xl font-bold tracking-tight">Welcome</h1>
            <p className="text-muted">Sign in or create an account to continue.</p>
          </div>
          <Suspense fallback={<div className="min-h-96" />}>
            <LoginForms searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}

async function LoginForms({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const next = safeNext(one(sp.next));
  const error = one(sp.error);
  const message = one(sp.message);
  const signup = one(sp.mode) === "signup";
  const modeHref = (m: string) => `/login?${new URLSearchParams({ next, mode: m })}`;

  const { user } = await getUser();
  if (user) redirect(next);

  return (
    <div className="space-y-8">
      {error && (
        <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-xl bg-accent/10 px-4 py-3 text-sm text-accent">
          {message}
        </p>
      )}

      <div className="grid gap-3">
        {(["google", "github"] as const).map((p) => (
          <form key={p} action={signInWithProvider} className="grid">
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="provider" value={p} />
            <button className="min-h-12 rounded-xl border border-border font-semibold transition hover:bg-surface">
              Continue with {p === "github" ? "GitHub" : "Google"}
            </button>
          </form>
        ))}
      </div>

      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>

      <div className="space-y-4">
        <nav aria-label="Account" className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 text-sm font-semibold">
          {[
            ["signin", "Sign in"],
            ["signup", "Create account"],
          ].map(([m, label]) => {
            const active = (m === "signup") === signup;
            return (
              <a
                key={m}
                href={modeHref(m)}
                aria-current={active ? "page" : undefined}
                className={`grid min-h-11 place-items-center rounded-lg transition ${
                  active ? "bg-background shadow-sm" : "text-muted hover:text-foreground"
                }`}
              >
                {label}
              </a>
            );
          })}
        </nav>

        {/* One submit button per mode, so pressing Enter always does what the page says. */}
        <form action={signup ? signUp : signIn} className="grid gap-3">
          <input type="hidden" name="next" value={next} />
          <label className="grid gap-1.5 text-sm font-medium">
            Email
            <input name="email" type="email" autoComplete="email" required className={field} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Password{signup && <span className="font-normal text-muted"> ({PASSWORD_HINT})</span>}
            <input
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={8}
              maxLength={72}
              required
              className={field}
            />
          </label>
          <button className="mt-2 min-h-12 rounded-xl bg-foreground font-semibold text-background transition hover:opacity-90">
            {signup ? "Create account" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
