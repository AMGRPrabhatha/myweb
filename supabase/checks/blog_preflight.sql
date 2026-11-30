-- READ ONLY. Run in the intended production project's Supabase SQL Editor.
-- These queries do not apply any migration or change any rows.

-- Expected: blog_posts_table NULL; helper and admin_profiles_table NOT NULL.
SELECT
  to_regclass('public.blog_posts') AS blog_posts_table,
  to_regclass('public.admin_profiles') AS admin_profiles_table,
  to_regprocedure('agency_private.is_active_admin()') AS admin_helper;

-- Look for other article-like tables (including private schemas). A match is a
-- reason to inspect its rows and reconcile content BEFORE running the migration.
-- A title/slug pair also catches differently named CMS tables.
SELECT n.nspname AS schema_name, c.relname AS table_name,
       array_agg(a.attname ORDER BY a.attnum) AS columns
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND a.attnum > 0 AND NOT a.attisdropped
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'storage', 'auth', 'realtime', 'extensions', 'supabase_migrations')
  AND n.nspname NOT LIKE 'pg_toast%'
GROUP BY n.nspname, c.relname
HAVING c.relname ~* '(blog|article|post)'
    OR (bool_or(a.attname = 'title') AND bool_or(a.attname = 'slug'))
ORDER BY n.nspname, c.relname;

-- Expected: zero rows. Existing bucket => migration will stop for review.
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets WHERE id = 'blog-images';

-- Confirm the existing helper checks auth.uid() against active admin_profiles,
-- is SECURITY DEFINER, and has a fixed safe search_path. Do not replace it here.
SELECT n.nspname AS schema_name, p.proname, p.prosecdef AS security_definer,
       p.proconfig AS settings, pg_get_functiondef(p.oid) AS definition,
       has_schema_privilege('authenticated', n.oid, 'USAGE') AS authenticated_schema_usage,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'agency_private' AND p.proname = 'is_active_admin';

-- Both owner/editor roles are intentionally supported by the existing app.
SELECT role, count(*) AS active_admin_count
FROM public.admin_profiles WHERE is_active = true GROUP BY role;

-- Review ALL Storage policies: permissive policies are ORed together, so an
-- existing broad policy could permit access despite the new scoped policies.
SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
ORDER BY policyname;
