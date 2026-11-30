import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { getUser } from "@/lib/supabase/server";
import { IMAGE_BUCKET, MAX_UPLOAD_BYTES, sniffImageType } from "@/lib/image-type";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return fail(401, "Please sign in again.");

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail(400, "No image was attached.");
  if (file.size > MAX_UPLOAD_BYTES) return fail(413, "That image is too large. Try one under 4 MB.");

  const input = new Uint8Array(await file.arrayBuffer());
  if (!sniffImageType(input)) return fail(415, "Only JPEG, PNG and WebP images are supported.");

  // Re-encode: applies EXIF rotation, drops all metadata (GPS included), and rejects malformed files.
  const out = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: 4096, height: 4096, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  if (!out) return fail(422, "That file couldn't be read as an image.");

  // Use the given chat if it's the user's (RLS hides others'), else start a new one.
  let chatId = form?.get("chatId")?.toString() ?? "";
  let newChat = false;
  const title = (file.name.replace(/\.[^.]+$/, "").trim() || "Photo").slice(0, 120);
  if (chatId) {
    if (!UUID.test(chatId)) return fail(400, "Unknown chat.");
    const { data } = await supabase.from("chats").select("id").eq("id", chatId).is("deleted_at", null).maybeSingle();
    if (!data) return fail(404, "Unknown chat.");
  } else {
    const { data, error } = await supabase.from("chats").insert({ user_id: user.id, title }).select("id").single();
    if (error) return fail(500, "Couldn't start a new chat. Please try again.");
    chatId = data.id;
    newChat = true;
  }
  // Roll back this request's own partial writes (not user content), so a failed upload leaves nothing behind.
  const cleanup = async (projectId?: string) => {
    if (newChat) await supabase.from("chats").delete().eq("id", chatId);
    else if (projectId) await supabase.from("projects").delete().eq("id", projectId);
  };

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .insert({ user_id: user.id, chat_id: chatId, name: title })
    .select("id")
    .single();
  if (projectError) {
    await cleanup();
    return fail(500, "Couldn't save the image. Please try again.");
  }

  const versionId = crypto.randomUUID();
  const path = `users/${user.id}/projects/${project.id}/versions/${versionId}.webp`;

  const { error: storageError } = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, out.data, { contentType: "image/webp", upsert: false });
  if (storageError) {
    await cleanup(project.id);
    return fail(500, "Couldn't store the image. Please try again.");
  }

  const { error: versionError } = await supabase.from("image_versions").insert({
    id: versionId,
    user_id: user.id,
    project_id: project.id,
    operation: "upload",
    storage_path: path,
    mime: "image/webp",
    width: out.info.width,
    height: out.info.height,
    bytes: out.data.length,
  });
  if (versionError) {
    await supabase.storage.from(IMAGE_BUCKET).remove([path]);
    await cleanup(project.id);
    return fail(500, "Couldn't save the image. Please try again.");
  }

  await supabase.from("projects").update({ current_version_id: versionId }).eq("id", project.id);
  await supabase.from("chats").update({ updated_at: new Date().toISOString() }).eq("id", chatId);

  revalidatePath("/", "layout");
  return NextResponse.json({ chatId, projectId: project.id, versionId });
}
