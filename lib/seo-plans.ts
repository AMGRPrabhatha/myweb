import type { Plan } from './types';

export const SEO_CATEGORY_LABEL = 'SEO & Search Optimization';
export const SEO_CATEGORY_DESCRIPTION = "Improve your website's visibility on Google, reach the right audience, and grow your business through effective search engine optimization.";

export const initialSEOPlan: Plan = {
  id: 'plan-seo-growth', slug: 'seo-growth', category: 'seo', platform: 'seo',
  title: 'SEO Growth Plan',
  subtitle: 'Boost your search visibility, improve organic traffic, and strengthen your online presence with a tailored SEO strategy.',
  pricingMode: 'recurring', currency: 'LKR', isEnquiryBased: true,
  oneTimeAmount: null, monthlyAmount: null, priceDisplay: 'Contact for a Quote',
  turnaroundTime: 'Monthly / Ongoing Service', status: 'published', displayOrder: 18,
  inclusions: [
    'SEO Website Audit', 'Keyword Research & Strategy', 'On-Page SEO Optimization',
    'Technical SEO Improvements', 'Meta Titles & Descriptions',
    'Google Search Console Setup & Monitoring', 'XML Sitemap & Indexing Optimization',
    'Internal Linking Optimization', 'Content SEO Recommendations', 'Monthly SEO Performance Reporting',
  ],
  exclusions: [],
};

export function validateSEOPlan(plan: Plan): string | null {
  if (plan.category !== 'seo' || plan.pricingMode !== 'recurring' || !plan.isEnquiryBased || plan.oneTimeAmount != null || plan.monthlyAmount != null) return 'SEO plans must use monthly, quote-based pricing without fixed amounts.';
  if (typeof plan.id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(plan.id)) return 'Invalid plan ID.';
  if (typeof plan.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plan.slug) || plan.slug.length > 160) return 'Use a lowercase URL slug with letters, numbers, and single hyphens.';
  if (typeof plan.title !== 'string' || !plan.title.trim() || plan.title.length > 200 || typeof plan.subtitle !== 'string' || !plan.subtitle.trim() || plan.subtitle.length > 2000) return 'Enter a title (up to 200 characters) and description (up to 2,000 characters).';
  if (!['draft','published'].includes(plan.status) || !Number.isSafeInteger(plan.displayOrder) || plan.displayOrder < 0) return 'Choose a valid publication status and nonnegative display order.';
  if (!Array.isArray(plan.inclusions) || !plan.inclusions.length || plan.inclusions.length > 50 || plan.inclusions.some(v => typeof v !== 'string' || !v.trim() || v.length > 500) || !Array.isArray(plan.exclusions) || plan.exclusions.length > 50 || plan.exclusions.some(v => typeof v !== 'string' || v.length > 500)) return 'Enter up to 50 features or exclusions, each no longer than 500 characters.';
  return null;
}
