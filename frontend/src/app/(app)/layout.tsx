import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/app/sidebar";
import { VoiceBar } from "@/components/voice/voice-bar";
import { getUser } from "@/lib/supabase/server";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex h-dvh">
      <Suspense fallback={<aside aria-hidden className="hidden w-72 shrink-0 border-r border-border bg-surface md:block" />}>
        <SidebarWithHistory />
      </Suspense>
      <main className="flex-1 overflow-y-auto pt-14 pb-28 md:pt-0">{children}</main>
      <VoiceBar />
    </div>
  );
}

async function SidebarWithHistory() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  // shortcut: loads the 200 most recent chats; add paging when history grows past that.
  const { data: chats } = await supabase
    .from("chats")
    .select("id, title, updated_at")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(200);

  return <Sidebar chats={chats ?? []} email={user.email ?? ""} />;
}
