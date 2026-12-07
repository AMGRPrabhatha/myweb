-- Run this file separately and commit it BEFORE the SEO plan/enquiry migration.
-- PostgreSQL cannot use a newly added enum value until its transaction commits.
-- Existing plan categories and records are left unchanged.
ALTER TYPE public.plan_category ADD VALUE IF NOT EXISTS 'seo';
