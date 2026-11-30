-- READ ONLY. Run after a successful manual migration.
SELECT id, slug, title, cardinality(content) AS content_blocks
FROM public.blog_posts ORDER BY created_at DESC, id;
-- Expected initially: six rows, IDs blog-1 through blog-6.

SELECT c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class c WHERE c.oid = 'public.blog_posts'::regclass;

SELECT policyname, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE (schemaname = 'public' AND tablename = 'blog_posts')
   OR (schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE '%blog images%')
ORDER BY schemaname, policyname;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets WHERE id = 'blog-images';
-- Expected: public true, 5242880 bytes, image/jpeg + image/png + image/webp.

-- Exercise public reads under the actual anon database role. No data changes.
BEGIN;
SET LOCAL ROLE anon;
SELECT count(*) AS publicly_readable_articles FROM public.blog_posts;
SELECT has_table_privilege(current_user, 'public.blog_posts', 'INSERT') AS can_insert,
       has_table_privilege(current_user, 'public.blog_posts', 'UPDATE') AS can_update,
       has_table_privilege(current_user, 'public.blog_posts', 'DELETE') AS can_delete;
-- Expected initially: count 6; each mutation privilege false.
ROLLBACK;
