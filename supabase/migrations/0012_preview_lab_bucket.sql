-- 0012_preview_lab_bucket.sql
-- Private storage bucket and RLS policies for Phase 10 preview prototype
-- (/photographer/preview-lab).
--
-- Folder convention:
--   preview-lab   {photographer_user_id}/{file}   e.g. 3f2c.../1710...-img-001-preview.jpg
--
-- Only generated JPEG previews are uploaded here; original RAW/JPEG files
-- never leave the photographer's browser.

-- ---------------------------------------------------------------------------
-- 1. Bucket: private, 5 MB limit, JPEG only.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('preview-lab', 'preview-lab', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. RLS policies on storage.objects for preview-lab (private bucket)
--    Only the owning photographer can read, upload, replace or delete files
--    inside their own {user_id}/ folder.
-- ---------------------------------------------------------------------------

create policy "preview-lab: owners read their own folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'preview-lab'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.current_user_role() = 'photographer'
  );

create policy "preview-lab: photographers upload to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'preview-lab'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.current_user_role() = 'photographer'
  );

create policy "preview-lab: photographers update their own files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'preview-lab'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.current_user_role() = 'photographer'
  )
  with check (
    bucket_id = 'preview-lab'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.current_user_role() = 'photographer'
  );

create policy "preview-lab: photographers delete their own files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'preview-lab'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.current_user_role() = 'photographer'
  );
