import { UploadDropzone } from "@/components/app/upload-dropzone";

export default function NewPhotoPage() {
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-8 px-6 py-12">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-bold tracking-tight">What are we editing today?</h1>
        <p className="text-muted">Upload a photo to start. Voice editing arrives in the next phase.</p>
      </div>
      <UploadDropzone />
    </div>
  );
}
