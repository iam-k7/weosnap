"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { WeoMark } from "@/components/brand/weo-mark";
import { MAX_UPLOAD_BYTES } from "@/lib/image-type";

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

/** Shrink big photos in the browser so they fit the upload limit. The server re-encodes anyway. */
async function fitForUpload(file: File): Promise<Blob> {
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  const bitmap = await createImageBitmap(file); // applies EXIF orientation
  const scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const q of [0.9, 0.8, 0.7, 0.6]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob;
  }
  throw new Error("That image is too large even after shrinking it.");
}

export function UploadDropzone({ chatId, compact = false }: { chatId?: string; compact?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    if (!ACCEPT.includes(file.type)) return setError("Only JPEG, PNG and WebP images are supported.");
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", await fitForUpload(file), file.name);
      if (chatId) body.append("chatId", chatId);
      const res = await fetch("/api/upload", { method: "POST", body });
      const json = await res.json().catch(() => ({ error: "Upload failed. Please try again." }));
      if (!res.ok) throw new Error(json.error);
      if (!chatId) router.push(`/c/${json.chatId}`);
      // The upload ran in a route handler, so the router doesn't know the sidebar changed.
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="w-full">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          upload(e.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed text-center transition ${
          compact ? "min-h-32 p-6" : "min-h-80 p-10"
        } ${over ? "border-accent bg-accent/5" : "border-border hover:border-accent/60 hover:bg-surface"} ${busy ? "pointer-events-none" : ""}`}
      >
        <input
          ref={input}
          type="file"
          accept={ACCEPT.join(",")}
          className="sr-only"
          onChange={(e) => upload(e.target.files?.[0])}
          disabled={busy}
        />
        {!compact && <WeoMark state={busy ? "thinking" : "idle"} size={96} label={busy ? "Uploading" : "WeoSnap"} />}
        <span aria-live="polite" className="space-y-1">
          <span className="block text-lg font-semibold">{busy ? "Uploading…" : compact ? "Add another photo" : "Drop a photo here"}</span>
          {!busy && <span className="block text-sm text-muted">or tap to choose · JPEG, PNG, WebP</span>}
        </span>
      </label>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
