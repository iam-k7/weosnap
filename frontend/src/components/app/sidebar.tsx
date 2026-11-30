"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { ThemeToggle } from "./theme-toggle";
import { groupByDay } from "@/lib/group-by-day";
import { deleteChat, renameChat } from "@/app/(app)/actions";
import { signOut } from "@/app/login/actions";

export type ChatSummary = { id: string; title: string; updated_at: string };

const noop = () => () => {};

export function Sidebar({ chats, email }: { chats: ChatSummary[]; email: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pathname = usePathname();
  const router = useRouter();
  // Day labels depend on the viewer's time zone, so group only after hydration.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  // Close the mobile drawer after navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // shortcut: filters the loaded list in the browser; move to a server search once history is paged.
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? chats.filter((c) => c.title.toLowerCase().includes(q)) : chats;
    return hydrated ? groupByDay(list) : [{ label: "", items: list }];
  }, [chats, query, hydrated]);

  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      setError(r.error ?? null);
      if (!r.error) after?.();
    });

  const onDelete = (c: ChatSummary) => {
    if (!confirm(`Delete “${c.title}” and all its images? This can't be undone.`)) return;
    run(() => deleteChat(c.id), () => pathname === `/c/${c.id}` && router.push("/"));
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Open history"
        className="fixed left-3 top-3 z-30 grid size-11 place-items-center rounded-xl border border-border bg-background md:hidden"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      </button>
      {open && <div onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-black/30 md:hidden" aria-hidden />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-border bg-surface transition-transform md:static md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <Link href="/" aria-label="WeoSnap home">
            <Wordmark size={30} />
          </Link>
          <button onClick={() => setOpen(false)} aria-label="Close history" className="grid size-11 place-items-center md:hidden">
            ✕
          </button>
        </div>

        <div className="space-y-2 px-3 py-2">
          <Link
            href="/"
            className="flex min-h-11 items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background hover:opacity-90"
          >
            + New photo
          </Link>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search history"
            aria-label="Search history"
            className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-accent"
          />
        </div>

        {error && (
          <p role="alert" className="mx-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <nav aria-label="Chat history" className="flex-1 overflow-y-auto px-2 py-2" aria-busy={pending}>
          {chats.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">Your photos will show up here.</p>}
          {chats.length > 0 && groups.every((g) => g.items.length === 0) && (
            <p className="px-3 py-6 text-center text-sm text-muted">No matches.</p>
          )}
          {groups.map((g) => (
            <section key={g.label || "all"} className="mb-3">
              {g.label && <h2 className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted">{g.label}</h2>}
              <ul>
                {g.items.map((c) => {
                  const active = pathname === `/c/${c.id}`;
                  return (
                    <li key={c.id} className={`group flex items-center rounded-xl ${active ? "bg-background shadow-sm" : "hover:bg-background/60"}`}>
                      {editing === c.id ? (
                        <form
                          className="flex-1 p-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const title = new FormData(e.currentTarget).get("title")?.toString() ?? "";
                            run(() => renameChat(c.id, title), () => setEditing(null));
                          }}
                        >
                          <input
                            name="title"
                            defaultValue={c.title}
                            maxLength={120}
                            autoFocus
                            aria-label="Chat title"
                            onBlur={() => setEditing(null)}
                            onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                            className="min-h-10 w-full rounded-lg border border-accent bg-background px-2 text-sm outline-none"
                          />
                        </form>
                      ) : (
                        <>
                          <Link href={`/c/${c.id}`} aria-current={active ? "page" : undefined} className="min-h-11 flex-1 truncate px-3 py-3 text-sm">
                            {c.title}
                          </Link>
                          <div className="flex pr-1 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                            <IconButton label={`Rename ${c.title}`} onClick={() => setEditing(c.id)}>
                              <path d="M4 20h4L19 9l-4-4L4 16v4z" />
                            </IconButton>
                            <IconButton label={`Delete ${c.title}`} onClick={() => onDelete(c)}>
                              <path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                            </IconButton>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        <div className="space-y-1 border-t border-border p-3 text-sm">
          <p className="truncate px-2 pb-1 text-muted" title={email}>
            {email}
          </p>
          <ThemeToggle className="min-h-11 w-full rounded-lg px-2 text-left hover:bg-background" />
          <form action={signOut}>
            <button className="min-h-11 w-full rounded-lg px-2 text-left hover:bg-background">Sign out</button>
          </form>
        </div>
      </aside>
    </>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label.split(" ")[0]} className="grid size-9 place-items-center rounded-lg text-muted hover:text-foreground">
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}
