# Agency Staff Administration Guide

This guide describes operational workflows for staff members managing inbound client briefs, updating project portfolios, configuring service packages, and inspecting transactional notifications.

---

## 1. Accessing the Staff Portal

- **URL:** Navigate to `/admin` (or `/admin/login`).
- **Authentication:** Staff users sign in with Supabase Auth credentials. Every admin page and mutation checks for an active matching `admin_profiles` record. Without Supabase configuration, the portal stays closed.
- **Setup:** Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` on the server. Apply `supabase/migrations/20261025_initial_schema.sql`, create a user in Supabase Authentication, then add an active row in `admin_profiles` with the same Auth user ID. There are no default credentials.
- **Roles:** The schema records `owner` and `editor`. Both currently have access to the admin portal and its actions; role-specific restrictions have not been implemented.

---

## 2. Managing Enquiries & Lead Triage (`/admin/leads`)

When a visitor submits the brief form on `/contact`, a private record is created with:
- Contact details (Name, Email, Phone, Company).
- Service interest (Website, Social Media, Both, or Help Me Decide).
- Project Brief (minimum 15 characters).
- Preselected Plan Snapshot (preserves inclusions/exclusions as they existed at the time of enquiry).
- Budget guideline and target timeline.

### Lead Status Lifecycle
1. **New:** Newly received submission requiring initial team review.
2. **Contacted:** Staff has sent initial email response or held a preliminary discovery call.
3. **Proposal Sent:** Formal scope of work, milestone schedule, and proposal have been delivered to the client.
4. **Won:** Client countersigned proposal and settled project commencement deposit.
5. **Closed:** Enquiry archived, rejected, or project completed.

### Internal Notes & Follow-up Dates
From any lead detail page (`/admin/leads/[id]`):
1. Review the client brief and preselected plan snapshot.
2. Enter internal triage notes in the right-hand panel (e.g. *"Discovery call scheduled for Thursday 2 PM with founder"*).
3. Optionally specify a **Next Follow-up Date** to track pending client responses.
4. Click **Save Internal Note** to append to the chronological audit timeline.

---

## 3. Notification Queue & Error Recovery (`/admin/notifications`)

The system utilizes an asynchronous retry-job pattern:
1. When an enquiry is submitted, the lead and a `notification_job` are written atomically to the database.
2. The server attempts to send an alert email via Resend / transactional email provider.
3. If the provider rejects the payload or encounters a network timeout:
   - The captured lead **remains safely preserved in the database**.
   - The notification job state changes to `failed` with a diagnostic error summary.
   - An alert banner appears on the main admin dashboard (`/admin`).
4. To retry delivery:
   - Navigate to `/admin/notifications`.
   - Review the error diagnostic.
   - Click **Retry Alert** to re-dispatch the notification.

---

## 4. Updating Portfolio Case Studies (`/admin/projects`)

- **Draft vs. Published:** Set a project's status to `draft` while gathering screenshots and drafting copy. Draft items are completely excluded from public visitors and search engine sitemaps.
- **Concept Demonstration Flag:** For concept projects, maintain `isConcept: true`. This ensures an honest, prominent badge appears across the website in compliance with truthful agency advertising rules.
- **Scope Items:** Add or remove delivered scope items line-by-line to adjust the bullet points displayed on the case study page.

---

## 5. Site Settings & Verified Contact Info (`/admin/settings`)

Use this screen to manage public business information:
- Agency Name & Tagline
- Official Business Email & Phone
- WhatsApp Business Number (used for the floating chat button)
- Public Office Location
- Official Social Media URLs (Facebook, Instagram, TikTok, LinkedIn)

*Note: Privileged database credentials, service role keys, and email API tokens are stored strictly in server environment variables and never entered into this form.*

---

## 6. Blog publishing and featured image uploads (`/admin/blog`)

Blog articles now persist in Supabase `public.blog_posts`. The old implementation
only changed an in-memory copy of the six bundled articles; it never inserted into
Supabase. Server restarts and separate Vercel instances could therefore lose a new
article, and a development hot-reload guard could reset the store as well. There
was no six-article query limit. A previously lost article cannot be recovered from
Supabase by this change; re-enter its original text from your saved copy.

### Required rollout order (manual approval required)

1. Review `supabase/migrations/20261130_blog_posts.sql` against the intended project.
   Back up any existing blog data and confirm that `public.blog_posts` and the
   `blog-images` bucket do not already exist. First run the read-only
   `supabase/checks/blog_preflight.sql` in the production SQL Editor; it checks
   other article-like tables, helper permissions, existing admins, and all
   Storage policies. The migration stops if either exists
   so that unexpected data/configuration cannot be overwritten. Do not drop an
   existing table or bucket to bypass this check; reconcile its schema first.
2. Confirm the existing admin schema and `agency_private.is_active_admin()` helper
   are installed. The helper authorizes active `admin_profiles` users, including
   both owner and editor roles, matching the existing admin panel.
3. After approving the database change, apply the migration in Supabase SQL Editor
   (or your established migration workflow). It creates the blog table and RLS
   policies, inserts the six existing bundled articles with their exact content,
   and creates the dedicated public `blog-images` bucket. Existing project and
   testimonial buckets have different limits and policies and are left untouched.
4. Run `supabase/checks/blog_verify.sql` after the migration to verify all six
   original rows, RLS policies, bucket configuration, and anonymous read/write
   privileges before deployment. The migration requests a PostgREST schema-cache
   reload only after a successful commit.
   The bucket must have a 5,242,880-byte limit and allow only `image/jpeg`,
   `image/png`, and `image/webp`. Its insert/select/delete policies require an
   active admin; insert paths are scoped to that user's UUID. No overwrite policy
   is granted. Public image URLs are readable without signing in.
5. On Vercel, confirm `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` match this project in the target environment.
   No new environment variables or service-role key are needed for blog writes
   or uploads. Keep any existing server-only service-role key used elsewhere
   out of public variables. Deploy/redeploy only after the migration is ready:
   the homepage, sitemap, and admin counters also read the persistent blog table.
   During a missing-table error (`PGRST205`/`42P01`), read queries temporarily
   serve the six bundled articles so these routes remain available. The admin
   blog listing shows a warning; saves/deletes still require a successful database
   operation. Once the table exists, it is authoritative: an empty table or a
   deleted article does not trigger fallback. Other permission/schema/network
   errors remain visible rather than silently showing bundled data.
6. Use an active admin account to run the acceptance checks below. No production
   test records or images were created automatically during implementation.

### Publishing and images

- Keep using the Featured Cover Image URL field or select **Upload Image**.
  JPG/JPEG, PNG, and WebP images up to 5 MB are supported. Progress is shown while
  uploading; the server verifies the stored file size and file signature before
  returning a final cover URL. The URL field and preview then update automatically.
- Uploads go directly to Supabase through a short-lived signed upload URL so a
  5 MB file does not pass through Vercel's function request body. The server copies
  verified bytes to a fresh `covers/<user UUID>/<random UUID>` path, then removes
  only that temporary incoming object. No service-role credentials enter the browser.
- An uploaded image is saved to the article only when **Publish Article** succeeds.
  The editor retains entries and displays errors if validation or database writes
  fail. Duplicate slugs are rejected. Editing updates the existing article ID.
- Replacing a cover never deletes the previous cover. Abandoned uploads and older
  covers can remain in Storage. Do not delete them without checking every stored
  reference. No automatic cover deletion or public delete endpoint is added.
- Blank lines separate paragraphs. `## Heading` and `### Subheading` render in
  both preview and the public article. Heading markers with one through six `#`
  are recognized (body `#` becomes an `h2` to keep the article title as the `h1`).
  Other Markdown features are not parsed. HTML is rendered as escaped text.

### Verification

Run `node scripts/verify-blog.cjs` for isolated application tests using mocked
Supabase and Next request/cache boundaries. These cover create/retrieve/edit,
duplicate and database failures, cache invalidation, admin/public list rendering,
pagination, upload progress and server verification, unauthorized handlers, safe
body rendering, and preservation of the six seed records. These tests do **not**
prove live Supabase policies, Storage/CORS, or browser behavior.

After an approved migration and deployment, use an agreed test article or staging
project to verify:

1. Sign in as an active admin. Create an article with a unique slug and headings.
2. Upload a real image of each supported type and check the preview/progress.
   Check rejection of an unsupported format and an image larger than 5 MB.
3. Publish, then verify the row in Supabase, `/admin/blog`, `/blog`, and its detail
   URL. Reload in a fresh session to confirm persistence across server requests.
4. Edit that article's text, slug, and cover. Verify the saved ID is unchanged,
   headings render, the old slug no longer resolves, and the old cover still exists.
5. Verify a duplicate slug and a failed database operation never show success.
6. Sign out and repeat mutation/upload attempts; then repeat as an authenticated
   user with no active admin profile. Both must fail. Test direct REST INSERT,
   UPDATE, DELETE and Storage upload/delete as these users to validate actual RLS.
7. In an incognito browser, verify published cover URLs load without authentication.

Local implementation results: TypeScript passed and all 16 isolated workflow
tests passed, including missing-table rendering of the homepage, public blog
listing/detail, and admin warning. Other homepage sections are stubbed in that
regression test; this is not a browser test. The latest `npm run build` completed
successfully, including compilation, type checking, and static page generation.
Webpack emitted non-fatal dependency-cache warnings. An earlier compiler-loading
failure did not recur in this run. All six bundled cover images and their author
avatars exist in `public/`. The earlier read-only live check returned `PGRST205`
for the missing `public.blog_posts` table, and the production SQL Editor query
confirmed `to_regclass('public.blog_posts')` is NULL. Live authenticated publishing,
Storage, actual RLS, and browser acceptance checks remain unverified pending the
approved migration.

The six bundled articles are the only blog record source found in the repository;
no other blog table/migration or database persistence path exists in the checked
code. A read-only attempt to inspect the connected API's schema inventory returned
HTTP 401, so absence of other production/private CMS tables is **not** verified.
Run the preflight catalog queries as the SQL Editor owner before applying the
migration. If they reveal another article table, inspect/export its records and
reconcile them with the seed first; the migration intentionally does not read,
delete, or update any such table.

To apply the exact SQL manually, open `supabase/migrations/20261130_blog_posts.sql`,
copy its entire contents (from `BEGIN` through `COMMIT`, including the complete
six-article JSON seed), and run it as one script in the intended Supabase project.
Do not run just the `CREATE TABLE` statement or omit the seed. If any statement
fails, run `ROLLBACK;` before inspecting the error. Do not drop existing objects
or remove guard checks to force the script through. Once the post-migration
checks pass, redeploy the reviewed code on Vercel with the existing matching
Supabase public URL and anon key. No new environment variables are required.

## 7. SEO plans and quote enquiries

`SEO & Search Optimization` is available in the homepage pricing tabs and `/plans`.
The initial `SEO Growth Plan` is a monthly/ongoing, quote-only service. Its CTA
uses `/contact?plan=seo-growth&service=seo`; the form retains that service and the
saved plan ID, and the enquiry stores a snapshot of the selected plan.

The existing bundled plans and their data are unchanged. Their legacy status
workflow still uses the existing local store. SEO plans alone use the existing
Supabase `public.plans` table so their create/edit/publish/unpublish operations
persist across Vercel instances. `/admin/plans` has a **Create SEO Plan** form and
an **Edit SEO Plan** form on each SEO record. Set status to Draft / Unpublished to
remove an SEO plan from public pricing and contact plan selection. No records are
automatically deleted. Authorized active owners/editors use the existing admin
session and existing plans RLS policy; no new credentials or Storage buckets are
introduced. Until the database is configured/migrated, the public catalogue can
show the bundled SEO example; attempted admin saves return an error rather than
pretending to persist it. A successful empty database query never restores that
fallback, so draft/unpublished plans stay hidden.

### Apply SQL manually before using SEO administration or accepting SEO enquiries

In the intended Supabase project, first inspect these read-only checks:

```sql
SELECT enumlabel FROM pg_enum e
JOIN pg_type t ON t.oid=e.enumtypid
JOIN pg_namespace n ON n.oid=t.typnamespace
WHERE n.nspname='public' AND t.typname='plan_category'
ORDER BY enumsortorder;
SELECT id,slug,category,status FROM public.plans
WHERE id='plan-seo-growth' OR slug='seo-growth' OR category::text='seo';
SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid='public.leads'::regclass AND contype='c';
SELECT policyname,cmd,roles,qual,with_check FROM pg_policies
WHERE schemaname='public' AND tablename='plans';
```

Review/export any existing SEO records. Confirm the expected active-admin policy
and enquiry service check match the repository schema. Apply these files **as two
separate SQL Editor runs**, with the first completed/committed before the second:

1. `supabase/migrations/20261207000100_seo_plan_category.sql`
2. `supabase/migrations/20261207000200_seo_growth_plan.sql`

Do not combine the files into one transaction: PostgreSQL requires the new enum
value to commit before it can be used. The second migration stops on unexpected
constraints, missing admin policies, or conflicting seed identifiers. It widens
the existing enquiry check without removing any allowed service, inserts the SEO
plan only if absent, and leaves every existing plan untouched. If it errors, run
`ROLLBACK;`, inspect the reported mismatch, and reconcile before retrying. Do not
remove guards to force it through. The final constraint validation may take a
lock briefly; schedule the migration appropriately for your database workload.

Afterward verify:

```sql
SELECT id,slug,category,status,pricing_mode,is_enquiry_based,
       one_time_amount,monthly_amount,cardinality(inclusions) AS feature_count
FROM public.plans WHERE category::text='seo';
SELECT pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid='public.leads'::regclass AND conname='leads_service_interest_check';
```

The initial plan should be published, recurring and enquiry-based, with NULL
amounts and 10 features. The service check must include `seo` and all four previous
values. No new Vercel variables are required. Existing Supabase URL/anon key and
admin Auth setup must match the project; the existing contact flow also needs its
server-only `SUPABASE_SERVICE_ROLE_KEY`. Redeploy the reviewed application after
the migrations. No migrations or deployment are performed automatically.

Run `node scripts/verify-seo-plans.cjs` for isolated checks without live writes.
After migration, manually verify create/edit/publish/unpublish as an active admin,
rejection as a non-admin, both public SEO tabs, and the Get a Quote contact flow.
Verify the saved enquiry has `service_interest='seo'`, the plan ID, and its
snapshot. Live Supabase RLS, migrations, persistence and enquiry delivery must be
checked in your environment; mocked tests do not establish these guarantees.
