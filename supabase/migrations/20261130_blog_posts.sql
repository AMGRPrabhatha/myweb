-- Review and apply manually before deploying the blog persistence changes.
-- Stops rather than altering an unexpected existing table or bucket.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.blog_posts') IS NOT NULL THEN
    RAISE EXCEPTION 'blog_posts already exists; inspect existing records/schema before applying';
  END IF;
  IF to_regprocedure('agency_private.is_active_admin()') IS NULL THEN
    RAISE EXCEPTION 'Apply the existing admin schema first';
  END IF;
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'blog-images') THEN
    RAISE EXCEPTION 'blog-images already exists; inspect bucket configuration and policies first';
  END IF;
END $$;

CREATE TABLE public.blog_posts (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{1,120}$'),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 200),
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  excerpt TEXT NOT NULL CHECK (length(btrim(excerpt)) BETWEEN 1 AND 2000),
  content TEXT[] NOT NULL CHECK (cardinality(content) > 0),
  category TEXT NOT NULL CHECK (length(btrim(category)) > 0),
  category_slug TEXT NOT NULL,
  read_time TEXT NOT NULL,
  published_at TEXT NOT NULL,
  cover_image TEXT NOT NULL,
  author JSONB NOT NULL CHECK (jsonb_typeof(author) = 'object'),
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX blog_posts_created_idx ON public.blog_posts (created_at DESC, id);
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blog_posts FROM anon, authenticated;
GRANT SELECT ON public.blog_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.blog_posts TO authenticated;
-- The current editor only saves published articles; preview stays in the browser.
CREATE POLICY "Public read blog articles" ON public.blog_posts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Active admins publish blog articles" ON public.blog_posts FOR INSERT TO authenticated
  WITH CHECK (agency_private.is_active_admin());
CREATE POLICY "Active admins edit blog articles" ON public.blog_posts FOR UPDATE TO authenticated
  USING (agency_private.is_active_admin()) WITH CHECK (agency_private.is_active_admin());
CREATE POLICY "Active admins delete blog articles" ON public.blog_posts FOR DELETE TO authenticated
  USING (agency_private.is_active_admin());

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('blog-images', 'blog-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']);
CREATE POLICY "Active admins upload blog images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'blog-images' AND agency_private.is_active_admin()
    AND (name LIKE ('incoming/' || auth.uid()::text || '/%') OR name LIKE ('covers/' || auth.uid()::text || '/%')));
CREATE POLICY "Active admins inspect blog images" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'blog-images' AND agency_private.is_active_admin());
CREATE POLICY "Active admins delete blog images" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'blog-images' AND agency_private.is_active_admin());
-- Public bucket URLs provide image reads. No anonymous write or overwrite policy.
-- No UPDATE policy: all uploads use fresh filenames and upsert=false.

-- The following six records are copied verbatim from initialBlogPosts.
-- This migration creates a new table and cannot overwrite existing blog records.
INSERT INTO public.blog_posts (id, slug, title, excerpt, content, category, category_slug, read_time, published_at, cover_image, author, tags, created_at)
SELECT id, slug, title, excerpt, content, category, category_slug, read_time, published_at, cover_image, author, tags, created_at
FROM jsonb_to_recordset($blog_seed$[
  {
    "id": "blog-1",
    "slug": "nextjs-app-router-conversion-architecture",
    "title": "How Next.js App Router & Server Components Support Faster Websites",
    "excerpt": "How server-rendered content, careful image loading and smaller client bundles can improve the experience of a Next.js website.",
    "content": [
      "Website speed affects how easily visitors can explore a page, especially on mobile connections. It is useful to measure loading and interaction with real-user Core Web Vitals data rather than relying on a single score.",
      "Next.js Server Components can render content on the server and reduce the JavaScript sent to the browser. The result still depends on the page's images, fonts, data requests and client-side components.",
      "The App Router supports caching, streaming and route-level rendering choices. We select these techniques according to each site's content and measure their effect during development.",
      "Semantic HTML, descriptive page titles, a sitemap and Open Graph previews help people and search engines understand and share a website. They do not guarantee a particular search ranking or conversion rate."
    ],
    "category": "Web Development",
    "category_slug": "web-development",
    "read_time": "5 min read",
    "published_at": "18 October 2026",
    "cover_image": "/images/blog/nextjs-performance.webp",
    "author": {
      "name": "Kasun Jayawardena",
      "role": "Lead Full-Stack Architect",
      "avatar": "/images/services/avatar-1.png"
    },
    "tags": [
      "Next.js",
      "Performance",
      "Web Engineering",
      "App Router"
    ],
    "created_at": "2026-10-18T00:00:00Z"
  },
  {
    "id": "blog-2",
    "slug": "coordinated-social-media-bridging-reach-to-conversions",
    "title": "Coordinated Social Media: Bridging the Gap Between Viral Reach and Conversions",
    "excerpt": "How coordinated social content and landing pages can give visitors a more consistent journey from discovery to enquiry.",
    "content": [
      "Most digital agencies operate in silos: a social media team creates attractive Instagram carousels and TikTok reels, while an entirely separate web agency builds the company website. The result? A disjointed customer experience.",
      "When a potential buyer clicks through from a short-form video to a page with mismatched copy, the experience can feel disconnected.",
      "Our combined delivery model synchronizes weekly creative batches with matching landing pages. Every promotion, lead magnet, or product drop has an optimized destination with pre-populated offer tags.",
      "Campaign links and enquiry tracking can help teams understand which social posts lead visitors to the website and which enquiries follow. Revenue attribution requires additional data and careful interpretation."
    ],
    "category": "Social Strategy",
    "category_slug": "social-strategy",
    "read_time": "6 min read",
    "published_at": "14 October 2026",
    "cover_image": "/images/blog/coordinated-social-media.webp",
    "author": {
      "name": "Maya Senanayake",
      "role": "Social Creative Director",
      "avatar": "/images/services/avatar-2.png"
    },
    "tags": [
      "Social Strategy",
      "Paid Ads",
      "Conversion Rate",
      "Attribution"
    ],
    "created_at": "2026-10-17T00:00:00Z"
  },
  {
    "id": "blog-3",
    "slug": "postgresql-and-supabase-architecture-for-modern-portals",
    "title": "Why We Use PostgreSQL & Supabase for Fast Client Portals and Lead Capture",
    "excerpt": "A look at server-validated enquiry forms, Row-Level Security and notification workflows for more reliable lead capture.",
    "content": [
      "Email delivery, spam filtering and unhandled errors can interrupt a contact workflow. Storing a validated enquiry separately from its notification makes it easier to inspect and recover from delivery problems.",
      "For web applications that need lead capture, PostgreSQL can store enquiry records while server-side validation checks submitted fields before processing.",
      "Supabase Row-Level Security (RLS) policies can restrict database access according to the role and permissions configured for an application. These rules should be tested alongside application authentication.",
      "Notification retries and a protected staff dashboard can help teams track follow-up when an email provider is temporarily unavailable."
    ],
    "category": "Architecture",
    "category_slug": "architecture",
    "read_time": "7 min read",
    "published_at": "08 October 2026",
    "cover_image": "/images/blog/postgresql-supabase-architecture.webp",
    "author": {
      "name": "Kasun Jayawardena",
      "role": "Lead Full-Stack Architect",
      "avatar": "/images/services/avatar-1.png"
    },
    "tags": [
      "PostgreSQL",
      "Supabase",
      "Databases",
      "Security"
    ],
    "created_at": "2026-10-16T00:00:00Z"
  },
  {
    "id": "blog-4",
    "slug": "short-form-video-reels-and-tiktok-for-b2b-brands",
    "title": "Short-Form Video for High-Ticket Brands: The 30-Day Content Playbook",
    "excerpt": "From 9:16 framing to clear captions, a practical approach to planning and editing short-form video for business audiences.",
    "content": [
      "Short-form video can help business audiences understand a product, service or point of view. The right platform and format depend on the audience and the message.",
      "An opening that states the topic clearly, readable subtitles and steady visual framing make a video easier to follow on mobile feeds.",
      "We produce 30-day batches from structured remote recording sessions or client footage, editing for pacing, sound design, and contextual on-screen diagrams.",
      "A clear call to action can guide interested viewers to a relevant page or conversation. Teams should measure actual enquiries before drawing conclusions about campaign performance."
    ],
    "category": "Content & Video",
    "category_slug": "content-video",
    "read_time": "4 min read",
    "published_at": "01 October 2026",
    "cover_image": "/images/blog/short-form-video-production.webp",
    "author": {
      "name": "Tariq Al-Mansoor",
      "role": "Video Production Specialist",
      "avatar": "/images/services/avatar-3.png"
    },
    "tags": [
      "Short-form Video",
      "Reels",
      "TikTok",
      "B2B Marketing"
    ],
    "created_at": "2026-10-15T00:00:00Z"
  },
  {
    "id": "blog-5",
    "slug": "delivering-digital-platforms-across-japan-europe-sri-lanka",
    "title": "Delivering Digital Platforms Across Borders: Lessons from Japan, Europe & Sri Lanka",
    "excerpt": "Practical considerations for cross-timezone collaboration, multilingual interfaces and project delivery across markets.",
    "content": [
      "Operating across global markets requires much more than translating copy into local languages. Cultural UX expectations vary drastically between Asian, European, and local markets.",
      "For a project serving users in Japan, teams may need to consider language support, local content conventions and clear technical information during user research.",
      "For a project serving users in Europe or the UK, accessibility, privacy requirements and local language choices should be reviewed for the specific audience.",
      "Cross-border delivery works best when teams agree on communication windows, decision owners and review milestones before work begins."
    ],
    "category": "Market Trends",
    "category_slug": "market-trends",
    "read_time": "8 min read",
    "published_at": "24 September 2026",
    "cover_image": "/images/blog/global-digital-delivery.webp",
    "author": {
      "name": "Maya Senanayake",
      "role": "Social Creative Director",
      "avatar": "/images/services/avatar-2.png"
    },
    "tags": [
      "Global Delivery",
      "Japan",
      "Europe",
      "Sri Lanka",
      "UI/UX"
    ],
    "created_at": "2026-10-14T00:00:00Z"
  },
  {
    "id": "blog-6",
    "slug": "the-2026-core-web-vitals-domination-checklist",
    "title": "The 2026 Core Web Vitals Checklist for Website Teams",
    "excerpt": "Practical ways to review Largest Contentful Paint, Cumulative Layout Shift and structured data on a website.",
    "content": [
      "Core Web Vitals describe loading, visual stability and responsiveness. Review field data where available and use page-level diagnostics to identify specific causes of slow or unstable experiences.",
      "Assigning explicit dimensions or aspect ratios to images and video containers can reduce layout shifts while those resources load.",
      "Font loading choices can also affect layout stability. Test fallback fonts and loading behaviour on the devices your visitors use.",
      "Use accurate structured data only when it matches the visible page content. Valid JSON-LD helps search engines interpret a page, but does not guarantee a rich result or a ranking improvement."
    ],
    "category": "Growth & SEO",
    "category_slug": "seo-growth",
    "read_time": "5 min read",
    "published_at": "15 September 2026",
    "cover_image": "/images/blog/core-web-vitals-lighthouse.webp",
    "author": {
      "name": "Kasun Jayawardena",
      "role": "Lead Full-Stack Architect",
      "avatar": "/images/services/avatar-1.png"
    },
    "tags": [
      "SEO",
      "Core Web Vitals",
      "Lighthouse",
      "Performance"
    ],
    "created_at": "2026-10-13T00:00:00Z"
  }
]$blog_seed$::jsonb) AS seed(
  id text, slug text, title text, excerpt text, content text[], category text, category_slug text,
  read_time text, published_at text, cover_image text, author jsonb, tags text[], created_at timestamptz
);
-- Delivered only after a successful commit. Refresh PostgREST's table cache.
NOTIFY pgrst, 'reload schema';
COMMIT;
