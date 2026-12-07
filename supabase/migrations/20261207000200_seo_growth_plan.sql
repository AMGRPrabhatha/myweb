-- Manual application only. Requires 20261207000100_seo_plan_category.sql to be committed.
-- Creates one new plan, widens the enquiry service check, and changes no old plans.
BEGIN;
DO $$
DECLARE
  service_column smallint;
  check_name text;
  check_expression text;
  check_count integer;
BEGIN
  IF to_regclass('public.plans') IS NULL OR to_regclass('public.leads') IS NULL
     OR to_regprocedure('agency_private.is_active_admin()') IS NULL THEN
    RAISE EXCEPTION 'Existing plans, leads, and admin schema must be installed first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid
                 JOIN pg_namespace n ON n.oid=t.typnamespace
                 WHERE n.nspname='public' AND t.typname='plan_category' AND e.enumlabel='seo') THEN
    RAISE EXCEPTION 'Apply and commit 20261207000100_seo_plan_category.sql first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.plans'::regclass AND relrowsecurity)
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='plans'
                    AND policyname='Admins manage plans' AND cmd='ALL' AND qual LIKE '%is_active_admin%') THEN
    RAISE EXCEPTION 'Expected active-admin plans RLS policy is missing; inspect policies before applying';
  END IF;
  IF EXISTS (SELECT 1 FROM public.plans WHERE (id='plan-seo-growth' OR slug='seo-growth')
             AND (id<>'plan-seo-growth' OR slug<>'seo-growth' OR category::text<>'seo')) THEN
    RAISE EXCEPTION 'SEO seed ID or slug conflicts with an existing plan; no plans have been changed';
  END IF;

  SELECT attnum INTO service_column FROM pg_attribute
    WHERE attrelid='public.leads'::regclass AND attname='service_interest' AND NOT attisdropped;
  SELECT count(*) INTO check_count FROM pg_constraint
    WHERE conrelid='public.leads'::regclass AND contype='c' AND service_column=ANY(conkey);
  SELECT conname, regexp_replace(pg_get_expr(conbin,conrelid),'[[:space:]()]','','g')
    INTO check_name,check_expression FROM pg_constraint
    WHERE conrelid='public.leads'::regclass AND contype='c' AND service_column=ANY(conkey)
    LIMIT 1;
  IF check_count<>1 OR check_name<>'leads_service_interest_check' OR check_expression NOT IN (
    'service_interest=ANYARRAY[''website''::text,''social''::text,''both''::text,''help_me_decide''::text]',
    'service_interest=ANYARRAY[''website''::text,''social''::text,''both''::text,''help_me_decide''::text,''seo''::text]'
  ) THEN
    RAISE EXCEPTION 'Unexpected enquiry service constraint. Inspect pg_get_constraintdef before reconciling; do not remove this guard';
  END IF;
END $$;

ALTER TABLE public.leads DROP CONSTRAINT leads_service_interest_check;
ALTER TABLE public.leads ADD CONSTRAINT leads_service_interest_check
  CHECK (service_interest IN ('website','social','both','help_me_decide','seo')) NOT VALID;
ALTER TABLE public.leads VALIDATE CONSTRAINT leads_service_interest_check;

INSERT INTO public.plans (
  id,slug,category,title,subtitle,pricing_mode,one_time_amount,monthly_amount,currency,
  is_enquiry_based,inclusions,exclusions,turnaround_time,status,display_order
) VALUES (
  'plan-seo-growth','seo-growth','seo','SEO Growth Plan',
  'Boost your search visibility, improve organic traffic, and strengthen your online presence with a tailored SEO strategy.',
  'recurring',NULL,NULL,'LKR',true,
  ARRAY[
    'SEO Website Audit','Keyword Research & Strategy','On-Page SEO Optimization',
    'Technical SEO Improvements','Meta Titles & Descriptions',
    'Google Search Console Setup & Monitoring','XML Sitemap & Indexing Optimization',
    'Internal Linking Optimization','Content SEO Recommendations','Monthly SEO Performance Reporting'
  ], ARRAY[]::text[], 'Monthly / Ongoing Service','published',18
)
-- A previous SEO seed (including admin edits or unpublication) is preserved.
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';
COMMIT;
