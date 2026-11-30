-- The old 'images' bucket is replaced by 'project-images' (DATABASE.md).
-- Its files were copied to the new bucket and removed through the Storage API before this runs.
drop policy "own images read" on storage.objects;
drop policy "own images insert" on storage.objects;
drop policy "own images delete" on storage.objects;
-- The empty bucket itself can only be deleted through the Storage API or the dashboard
-- (SQL deletes on storage tables are blocked): Storage -> images -> Delete bucket.
