'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { savePlanAction } from '@/lib/actions';
import { initialSEOPlan, SEO_CATEGORY_LABEL } from '@/lib/seo-plans';
import type { Plan } from '@/lib/types';

export default function SEOPlanEditor({ plan }: { plan?: Plan }) {
  const router = useRouter();
  const newId = useRef<string>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const initial = plan ?? initialSEOPlan;
  const inputClass = 'mt-1 w-full rounded-lg border border-warm-300 bg-white p-2 text-sm text-ink';
  const lines = (value: FormDataEntryValue | null) => String(value ?? '').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget, data = new FormData(form);
    newId.current ??= `plan-seo-${crypto.randomUUID()}`;
    const updated: Plan = {
      ...initial, id: plan?.id ?? newId.current, category: 'seo', platform: 'seo',
      title: String(data.get('title') ?? '').trim(), slug: String(data.get('slug') ?? '').trim(),
      subtitle: String(data.get('subtitle') ?? '').trim(), status: data.get('status') as Plan['status'],
      inclusions: lines(data.get('inclusions')), exclusions: lines(data.get('exclusions')),
      displayOrder: Number(data.get('displayOrder')), pricingMode: 'recurring',
      isEnquiryBased: true, oneTimeAmount: null, monthlyAmount: null,
    };
    setPending(true); setError(''); setMessage('');
    try {
      const result = await savePlanAction(updated,!plan);
      if (!result.success) { setError(result.error || 'The plan was not saved.'); return; }
      setMessage(plan ? 'SEO plan saved.' : 'SEO plan created.');
      if (!plan) { form.reset(); newId.current = undefined; }
      router.refresh();
    } catch { setError('Could not save this SEO plan. Your entries have been retained.'); }
    finally { setPending(false); }
  };

  return (
    <details className="rounded-xl border border-warm-300 bg-warm-50 p-4 text-xs">
      <summary className="cursor-pointer font-bold text-cobalt">{plan ? 'Edit SEO Plan' : 'Create SEO Plan'}</summary>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <p className="font-semibold text-ink">Category: {SEO_CATEGORY_LABEL}</p>
        <p className="text-ink-600">Contact for a Quote · Monthly / Ongoing Service</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>Plan name<input name="title" required maxLength={200} defaultValue={initial.title} className={inputClass} /></label>
          <label>URL slug<input name="slug" required maxLength={160} defaultValue={plan?.slug ?? ''} placeholder="seo-growth-custom" className={inputClass} /></label>
        </div>
        <label className="block">Description<textarea name="subtitle" required maxLength={2000} rows={3} defaultValue={initial.subtitle} className={inputClass} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>Included features (one per line)<textarea name="inclusions" required rows={10} defaultValue={initial.inclusions.join('\n')} className={inputClass} /></label>
          <label>Exclusions (one per line)<textarea name="exclusions" rows={5} defaultValue={initial.exclusions.join('\n')} className={inputClass} /></label>
          <label>Publication status<select name="status" defaultValue={plan?.status ?? 'draft'} className={inputClass}><option value="draft">Draft / Unpublished</option><option value="published">Published</option></select></label>
          <label>Display order<input name="displayOrder" type="number" required min={0} step={1} defaultValue={initial.displayOrder} className={inputClass} /></label>
        </div>
        {error && <p role="alert" className="text-rose-600">{error}</p>}
        {message && <p role="status" className="text-emerald-600">{message}</p>}
        <button disabled={pending} className="rounded-lg bg-ink px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{pending ? 'Saving…' : plan ? 'Save SEO Plan' : 'Create SEO Plan'}</button>
      </form>
    </details>
  );
}
