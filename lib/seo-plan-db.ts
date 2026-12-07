import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { unstable_noStore as noStore } from 'next/cache';
import { createAdminSessionClient } from './admin-auth';
import { initialSEOPlan } from './seo-plans';
import type { Plan } from './types';

type PlanRow = {
  id: string; slug: string; title: string; subtitle: string; pricing_mode: Plan['pricingMode'];
  one_time_amount: number | null; monthly_amount: number | null; currency: string;
  is_enquiry_based: boolean; inclusions: string[]; exclusions: string[];
  turnaround_time: string | null; revisions: string | null;
  status: Plan['status']; display_order: number;
};
function fromRow(row: PlanRow): Plan {
  return {
    id: row.id, slug: row.slug, category: 'seo', platform: 'seo', title: row.title, subtitle: row.subtitle,
    pricingMode: row.pricing_mode, oneTimeAmount: row.one_time_amount, monthlyAmount: row.monthly_amount,
    currency: row.currency, isEnquiryBased: row.is_enquiry_based, priceDisplay: 'Contact for a Quote',
    inclusions: row.inclusions, exclusions: row.exclusions, turnaroundTime: row.turnaround_time ?? undefined,
    revisions: row.revisions ?? undefined, status: row.status, displayOrder: row.display_order,
  };
}
function publicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function migrationMissing(error: { code?: string }) {
  return ['42P01','PGRST205','22P02'].includes(error.code ?? '');
}

/** Legacy plans stay untouched. Only SEO records use the existing plans table. */
export async function getSEOPlans(includeDrafts = false): Promise<Plan[]> {
  noStore();
  const client = includeDrafts ? createAdminSessionClient() : publicClient();
  if (!client) return [structuredClone(initialSEOPlan)];
  const result: Plan[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = client.from('plans').select('*').eq('category','seo');
    if (!includeDrafts) query = query.eq('status','published');
    const { data, error } = await query.order('display_order').order('id').range(offset,offset+499);
    // Before migration, keep the public site usable; writes never use fallback.
    if (error) {
      if (migrationMissing(error)) return [structuredClone(initialSEOPlan)];
      throw error;
    }
    result.push(...((data ?? []) as PlanRow[]).map(fromRow));
    if (!data || data.length < 500) return result;
  }
}

export async function getSEOPlanById(id: string, includeDrafts = false): Promise<Plan | null> {
  return (await getSEOPlans(includeDrafts)).find(plan => plan.id === id || plan.slug === id) ?? null;
}

export async function saveSEOPlan(plan: Plan, isNew: boolean): Promise<Plan> {
  const client = createAdminSessionClient();
  if (!client) throw new Error('Supabase admin access is not configured.');
  const row = {
    id: plan.id, slug: plan.slug, category: 'seo', title: plan.title.trim(), subtitle: plan.subtitle.trim(),
    pricing_mode: 'recurring', one_time_amount: null, monthly_amount: null, currency: 'LKR',
    is_enquiry_based: true, inclusions: plan.inclusions, exclusions: plan.exclusions,
    turnaround_time: 'Monthly / Ongoing Service', revisions: plan.revisions ?? null,
    status: plan.status, display_order: plan.displayOrder, updated_at: new Date().toISOString(),
  };
  // Never upsert: neither duplicate creates nor SEO edits may overwrite another category.
  const query = isNew ? client.from('plans').insert(row)
    : client.from('plans').update(row).eq('id',plan.id).eq('category','seo');
  const { data, error } = await query.select('*').single();
  if (error) throw error;
  if (!data) throw new Error('No saved SEO plan was returned.');
  return fromRow(data as PlanRow);
}
