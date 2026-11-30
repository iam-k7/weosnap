"use server";

import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/server";

type Result = { error?: string };

export async function renameChat(id: string, title: string): Promise<Result> {
  const clean = title.trim().slice(0, 120);
  if (!clean) return { error: "Title can't be empty." };
  const { supabase, user } = await getUser();
  if (!user) return { error: "Please sign in again." };

  const { error } = await supabase.from("chats").update({ title: clean }).eq("id", id).is("deleted_at", null);
  if (error) return { error: "Couldn't rename the chat." };
  revalidatePath("/", "layout");
  return {};
}

export async function deleteChat(id: string): Promise<Result> {
  const { supabase, user } = await getUser();
  if (!user) return { error: "Please sign in again." };

  // Soft delete (DATABASE.md): rows and files stay until the 30-day purge job removes them.
  const now = new Date().toISOString();
  const { error: projectsError } = await supabase
    .from("projects")
    .update({ deleted_at: now })
    .eq("chat_id", id)
    .is("deleted_at", null);
  if (projectsError) return { error: "Couldn't delete the chat." };

  const { error } = await supabase.from("chats").update({ deleted_at: now }).eq("id", id).is("deleted_at", null);
  if (error) return { error: "Couldn't delete the chat." };
  revalidatePath("/", "layout");
  return {};
}
