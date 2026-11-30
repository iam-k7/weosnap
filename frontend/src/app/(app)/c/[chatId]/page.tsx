import { Suspense } from "react";
import { notFound } from "next/navigation";
import { UploadDropzone } from "@/components/app/upload-dropzone";
import { getUser } from "@/lib/supabase/server";
import { IMAGE_BUCKET } from "@/lib/image-type";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ChatPage({ params }: PageProps<"/c/[chatId]">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-sm text-muted">Loading photos…</p>}>
      <Chat params={params} />
    </Suspense>
  );
}

async function Chat({ params }: Pick<PageProps<"/c/[chatId]">, "params">) {
  const { chatId } = await params;
  if (!UUID.test(chatId)) notFound();

  const { supabase, user } = await getUser();
  if (!user) notFound();

  // RLS returns nothing for another user's chat, so it 404s like a missing one.
  const { data: chat } = await supabase.from("chats").select("id, title").eq("id", chatId).is("deleted_at", null).maybeSingle();
  if (!chat) notFound();

  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, current_version_id")
    .eq("chat_id", chatId)
    .is("deleted_at", null)
    .order("created_at");
  const versionIds = (projects ?? []).flatMap((p) => p.current_version_id ?? []);
  const { data: versions } = versionIds.length
    ? await supabase.from("image_versions").select("id, storage_path, width, height").in("id", versionIds)
    : { data: [] };
  const { data: signed } = versions?.length
    ? await supabase.storage.from(IMAGE_BUCKET).createSignedUrls(versions.map((v) => v.storage_path), 3600)
    : { data: [] };

  const urls = new Map(signed?.map((s) => [s.path, s.signedUrl]));
  const shown = (projects ?? []).flatMap((p) => {
    const v = versions?.find((v) => v.id === p.current_version_id);
    return v ? [{ ...p, version: v, url: urls.get(v.storage_path) }] : [];
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-10">
      <h1 className="text-2xl font-bold tracking-tight">{chat.title}</h1>
      {shown.map((p) => {
        const { url, version } = p;
        return (
          <figure key={p.id} className="overflow-hidden rounded-3xl border border-border bg-surface">
            {url ? (
              // Signed, short-lived private URL: next/image would cache it under a shared key.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={p.name} width={version.width} height={version.height} className="h-auto w-full" />
            ) : (
              <p className="p-10 text-center text-sm text-muted">This image couldn&apos;t be loaded.</p>
            )}
            <figcaption className="px-5 py-3 text-sm text-muted">{p.name}</figcaption>
          </figure>
        );
      })}
      <UploadDropzone chatId={chatId} compact={shown.length > 0} />
    </div>
  );
}
