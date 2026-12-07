'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { db } from './db';
import { PUBLIC_PROJECTS_CACHE_TAG } from './project-db';
import { validateSEOPlan } from './seo-plans';
import { validateBlogPost } from './blog-content';
import { requireAdmin, getAdminProfile } from './admin-auth';
import { BlogPost, LeadStatus, Plan, Project, ServiceInterest, SiteSettings, Testimonial } from './types';

// Rate Limiter: In-memory sliding window
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(identifier: string, limit = 5, windowMs = 600000): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(identifier);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(identifier, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (record.count >= limit) {
    return false;
  }

  record.count += 1;
  return true;
}

export interface EnquiryFormState {
  success?: boolean;
  message?: string;
  leadId?: string;
  errors?: Record<string, string>;
  inputValues?: {
    name?: string;
    email?: string;
    phone?: string;
    businessName?: string;
    serviceInterest?: string;
    projectBrief?: string;
    budgetRange?: string;
    targetTimeline?: string;
    existingWebsite?: string;
    existingPlatforms?: string;
    selectedPlanId?: string;
    submissionKey?: string;
  };
}

export async function submitEnquiry(
  prevState: EnquiryFormState | null,
  formData: FormData
): Promise<EnquiryFormState> {
  const rawData = {
    botField: formData.get('hp_field')?.toString().trim() || '',
    submissionKey: formData.get('submissionKey')?.toString().trim() || `key-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: formData.get('name')?.toString().trim() || '',
    email: formData.get('email')?.toString().trim() || '',
    phone: formData.get('phone')?.toString().trim() || '',
    businessName: formData.get('businessName')?.toString().trim() || '',
    serviceInterest: formData.get('serviceInterest')?.toString().trim() as ServiceInterest,
    projectBrief: formData.get('projectBrief')?.toString().trim() || '',
    budgetRange: formData.get('budgetRange')?.toString().trim() || '',
    targetTimeline: formData.get('targetTimeline')?.toString().trim() || '',
    existingWebsite: formData.get('existingWebsite')?.toString().trim() || '',
    existingPlatforms: formData.get('existingPlatforms')?.toString().trim() || '',
    selectedPlanId: formData.get('selectedPlanId')?.toString().trim() || '',
    source: formData.get('source')?.toString().trim() || 'Website Contact Form',
  };

  // Bot honeypot check
  if (rawData.botField) {
    return { success: false, message: 'Unable to submit this enquiry. Please try again.', errors: { form: 'Submission rejected.' } };
  }

  // Rate limit check by email/submission key
  const rateLimitKey = rawData.email.toLowerCase() || 'anon';
  if (!checkRateLimit(rateLimitKey)) {
    return {
      success: false,
      message: 'Too many submissions received. Please wait a few minutes before trying again.',
      errors: { form: 'Submission rate limit exceeded. Please wait a few minutes.' },
      inputValues: rawData,
    };
  }

  // Strict Server Validation
  const errors: Record<string, string> = {};

  if (!rawData.name || rawData.name.length < 2) {
    errors.name = 'Please provide your name (at least 2 characters).';
  } else if (rawData.name.length > 100) {
    errors.name = 'Name cannot exceed 100 characters.';
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!rawData.email || !emailRegex.test(rawData.email)) {
    errors.email = 'Please provide a valid email address.';
  }

  const validInterests: ServiceInterest[] = ['website', 'social', 'both', 'help_me_decide', 'seo'];
  if (!rawData.serviceInterest || !validInterests.includes(rawData.serviceInterest)) {
    errors.serviceInterest = 'Please select a service interest.';
  }

  if (!rawData.projectBrief || rawData.projectBrief.length < 5) {
    errors.projectBrief = 'Please describe what you are trying to solve.';
  } else if (rawData.projectBrief.length > 4000) {
    errors.projectBrief = 'Brief cannot exceed 4,000 characters.';
  }

  if (rawData.phone && rawData.phone.length > 30) {
    errors.phone = 'Phone number is too long.';
  }

  if (rawData.businessName && rawData.businessName.length > 120) {
    errors.businessName = 'Business name is too long.';
  }

  if (Object.keys(errors).length > 0) {
    return {
      success: false,
      errors,
      inputValues: rawData,
      message: 'Please review and correct the errors below.',
    };
  }

  try {
    // Snapshot selected plan if provided
    let planSnapshot = null;
    if (rawData.selectedPlanId) {
      const plan = await db.getPlanById(rawData.selectedPlanId);
      if (plan) {
        planSnapshot = {
          id: plan.id,
          slug: plan.slug,
          title: plan.title,
          category: plan.category,
          pricingMode: plan.pricingMode,
          oneTimeAmount: plan.oneTimeAmount,
          monthlyAmount: plan.monthlyAmount,
          currency: plan.currency,
          inclusions: plan.inclusions,
          exclusions: plan.exclusions,
        };
      }
    }

    // Save lead and notification job in single operation
    const { lead, job, created } = await db.saveLeadWithJob({
      submissionKey: rawData.submissionKey,
      name: rawData.name,
      email: rawData.email,
      phone: rawData.phone || undefined,
      businessName: rawData.businessName || undefined,
      serviceInterest: rawData.serviceInterest,
      projectBrief: rawData.projectBrief,
      budgetRange: rawData.budgetRange || undefined,
      targetTimeline: rawData.targetTimeline || undefined,
      existingWebsite: rawData.existingWebsite || undefined,
      existingPlatforms: rawData.existingPlatforms || undefined,
      selectedPlanId: rawData.selectedPlanId || undefined,
      planSnapshot,
      source: rawData.source,
    });

    // Attempt notification delivery
    if (created && job) {
      try {
        await triggerEmailNotification(lead.id, job.id, lead);
      } catch (notificationError) {
        console.error('Lead persisted, but notification processing failed:', notificationError);
      }
    }

    revalidatePath('/admin');
    revalidatePath('/admin/leads');

    return {
      success: true,
      leadId: lead.id,
      message: 'Thank you! Your project brief has been received. Our team will review your requirements and reach out within 1 business day.',
    };
  } catch (err: unknown) {
    console.error('Enquiry persistence failed:', err);
    return {
      success: false,
      message: 'We could not save your enquiry. Your entries have been retained. Please try again later.',
      errors: { form: 'Enquiry was not saved.' },
      inputValues: rawData,
    };
  }
}

// Notification handler with truthful logging and failure recording
async function triggerEmailNotification(leadId: string, jobId: string, lead: any) {
  const emailApiKey = process.env.RESEND_API_KEY;

  if (!emailApiKey) {
    // The enquiry is persisted; leave the alert as failed until delivery is configured.
    await db.updateNotificationJob(jobId, {
      state: 'failed',
      attemptCount: 0,
      errorSummary: 'RESEND_API_KEY is not configured. Lead saved; email not sent.',
    });
    return;
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${emailApiKey}`,
      },
      body: JSON.stringify({
        from: 'Design1X <notifications@design1x.com>',
        to: process.env.AGENCY_NOTIFICATION_EMAIL || 'design1xconnect@gmail.com',
        subject: `New Project Enquiry: ${lead.name} (${lead.serviceInterest})`,
        html: `
          <h2>New Website & Social Media Project Brief</h2>
          <p><strong>Name:</strong> ${lead.name}</p>
          <p><strong>Email:</strong> ${lead.email}</p>
          <p><strong>Business:</strong> ${lead.businessName || 'Not specified'}</p>
          <p><strong>Service:</strong> ${lead.serviceInterest}</p>
          <p><strong>Plan:</strong> ${lead.planSnapshot?.title || 'None preselected'}</p>
          <p><strong>Brief:</strong></p>
          <p>${lead.projectBrief.replace(/\n/g, '<br/>')}</p>
        `,
      }),
    });

    if (res.ok) {
      await db.updateNotificationJob(jobId, {
        state: 'success',
        attemptCount: 1,
      });
    } else {
      const errJson = await res.text();
      await db.updateNotificationJob(jobId, {
        state: 'failed',
        attemptCount: 1,
        errorSummary: `Provider rejected request: ${errJson.substring(0, 150)}`,
      });
    }
  } catch (err: any) {
    await db.updateNotificationJob(jobId, {
      state: 'failed',
      attemptCount: 1,
      errorSummary: `Provider timeout/network error: ${err.message}`,
    });
  }
}

// Admin Action: Update lead status
export async function updateLeadStatusAction(leadId: string, status: LeadStatus) {
  await requireAdmin();
  const updated = await db.updateLeadStatus(leadId, status);
  revalidatePath('/admin');
  revalidatePath('/admin/leads');
  revalidatePath(`/admin/leads/${leadId}`);
  return { success: Boolean(updated) };
}

// Admin Action: Add lead note
export async function addLeadNoteAction(formData: FormData) {
  await requireAdmin();
  const leadId = formData.get('leadId')?.toString();
  const note = formData.get('note')?.toString().trim();
  const followUpDate = formData.get('followUpDate')?.toString().trim() || null;
  const authorName = formData.get('authorName')?.toString().trim() || 'Staff Member';

  if (!leadId || !note) {
    return { success: false, error: 'Note content cannot be empty.' };
  }

  await db.addLeadNote({
    leadId,
    authorId: 'staff-current',
    authorName,
    note,
    followUpDate,
  });

  revalidatePath(`/admin/leads/${leadId}`);
  return { success: true };
}

// Admin Action: Retry notification job
export async function retryNotificationJobAction(jobId: string) {
  await requireAdmin();
  const jobs = await db.getNotificationJobs();
  const job = jobs.find(j => j.id === jobId);
  if (!job) return { success: false, error: 'Job not found' };

  const lead = await db.getLeadById(job.leadId);
  if (!lead) return { success: false, error: 'Associated lead not found' };

  await triggerEmailNotification(lead.id, job.id, lead);
  revalidatePath('/admin');
  revalidatePath('/admin/notifications');
  return { success: true };
}

// Admin Action: Save project
export async function saveProjectAction(project: Project) {
  await requireAdmin();
  if (!project.coverImage || !(/^(https:\/\/|\/(?!\/))/.test(project.coverImage))) {
    return { success: false, error: 'Use a permanent HTTPS image URL or a public image path.' };
  }
  try {
    await db.saveProject(project);
    revalidateTag(PUBLIC_PROJECTS_CACHE_TAG);
    revalidatePath('/');
    revalidatePath('/work');
    revalidatePath(`/work/${project.slug}`);
    revalidatePath('/admin/projects');
    return { success: true };
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
    console.error('Project save failed', { projectId: project.id, category: project.category, code, message });
    if (code === '23505') return { success: false, error: 'A project with this URL slug already exists. Choose another slug.' };
    if (code === '42501') return { success: false, error: 'Your account is not allowed to save projects.' };
    if (code === '23514' && message.includes('projects_category_check')) {
      return { success: false, error: 'This project category is not enabled in the database yet. Apply the project categories migration before saving.' };
    }
    return { success: false, error: `The project could not be saved to the database${code ? ` (error ${code})` : ''}. Please try again.` };
  }
}

export async function deleteProjectAction(projectId: string) {
  await requireAdmin();
  try {
    const project = (await db.getProjects()).find(item => item.id === projectId);
    if (!project) return { success: false, error: 'This project is no longer in the database.' };

    const deleted = await db.deleteProject(projectId);
    if (!deleted) return { success: false, error: 'The database did not delete this project. Refresh and try again.' };
    revalidateTag(PUBLIC_PROJECTS_CACHE_TAG);
    revalidatePath('/');
    revalidatePath('/work');
    revalidatePath(`/work/${project.slug}`);
    revalidatePath('/admin');
    revalidatePath('/admin/projects');
    revalidatePath('/sitemap.xml');
    return { success: true };
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    console.error('Project deletion failed', { projectId, code });
    if (code === '23503') return { success: false, error: 'This project is linked to other database records. No records were deleted.' };
    if (code === '42501') return { success: false, error: 'Your account is not allowed to delete projects.' };
    if (code === '42P01' || code === 'PGRST205') return { success: false, error: 'The projects table is unavailable. Check the production Supabase setup.' };
    return { success: false, error: 'The database could not delete this project. Please try again.' };
  }
}

// Admin Action: Save plan
export async function savePlanAction(plan: Plan, isNew = false) {
  if (!(await getAdminProfile())) return { success: false, error: 'An active admin session is required.' };
  if (plan?.category === 'seo') {
    const error = validateSEOPlan(plan);
    if (error) return { success: false, error };
  }
  try {
    const saved = await db.savePlan(plan,isNew);
    revalidatePath('/');
    revalidatePath('/plans');
    revalidatePath('/contact');
    revalidatePath('/admin');
    revalidatePath('/admin/plans');
    return { success: true, plan: saved };
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    console.error('Plan save failed', { code });
    if (code === '23505') return { success: false, error: 'This plan ID or URL slug is already in use. Choose another slug.' };
    if (['42P01','PGRST205','22P02'].includes(code)) return { success: false, error: 'Apply the SEO category and plan migrations in Supabase before saving SEO plans.' };
    if (code === '42501') return { success: false, error: 'Your account is not authorized to manage plans.' };
    return { success: false, error: 'The plan was not saved. Check Supabase configuration, permissions, and that the record still exists.' };
  }
}

// Admin Action: Update settings
export async function updateSettingsAction(settings: Partial<SiteSettings>) {
  await requireAdmin();
  await db.updateSettings(settings);
  revalidatePath('/');
  revalidatePath('/about');
  revalidatePath('/contact');
  revalidatePath('/admin/settings');
  return { success: true };
}

// Admin Action: Save blog post
export async function saveBlogPostAction(post: BlogPost, isNew = false) {
  if (!(await getAdminProfile())) return { success: false, error: 'Your admin session has expired or is not authorized. Sign in again before publishing.' };
  const validationError = validateBlogPost(post);
  if (validationError) return { success: false, error: validationError };
  try {
    const previous = await db.getBlogPostById(post.id);
    const saved = await db.saveBlogPost(post, isNew);
    revalidateBlog(saved.id, saved.slug, previous?.slug);
    return { success: true, post: saved };
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    console.error('Blog save failed', { id: post.id, code });
    if (code === '23505') return { success: false, error: 'An article with this URL slug or ID already exists. Choose a different slug or reload the editor.' };
    if (code === '42501') return { success: false, error: 'Your account does not have permission to publish articles.' };
    if (code === 'PGRST205' || code === '42P01') return { success: false, error: 'The blog database is not installed. Apply the blog posts migration in Supabase before publishing.' };
    if (code === 'PGRST116') return { success: false, error: 'The article was not saved. It may have been deleted or your account may no longer have edit permission.' };
    return { success: false, error: 'The article could not be saved to Supabase. Your entries are still here. Check the database configuration and try again.' };
  }
}

function revalidateBlog(id: string, slug: string, previousSlug?: string) {
  revalidatePath('/blog');
  revalidatePath(`/blog/${slug}`);
  if (previousSlug && previousSlug !== slug) revalidatePath(`/blog/${previousSlug}`);
  revalidatePath('/admin/blog');
  revalidatePath(`/admin/blog/${id}`);
  revalidatePath('/admin', 'layout');
  revalidatePath('/');
  revalidatePath('/sitemap.xml');
}

// Admin Action: Delete blog post (images are deliberately retained).
export async function deleteBlogPostAction(id: string) {
  if (!(await getAdminProfile())) return { success: false, error: 'Admin sign-in is required.' };
  try {
    const previous = await db.getBlogPostById(id);
    const success = await db.deleteBlogPost(id);
    if (!success) return { success: false, error: 'The article could not be deleted. It may already be gone or your account may not have permission.' };
    revalidateBlog(id, previous?.slug || '');
    return { success: true };
  } catch {
    return { success: false, error: 'Could not delete the article from Supabase. Please try again.' };
  }
}

// Admin Action: Save testimonial
export async function saveTestimonialAction(testimonial: Testimonial) {
  await requireAdmin();
  if (!(/^(https:\/\/[^/\s]+|\/[^/\s])/.test(testimonial.videoThumbnail) && !/\s/.test(testimonial.videoThumbnail))) {
    return { success: false, error: 'Use a permanent HTTPS image URL or a public image path.' };
  }
  try {
    const saved = await db.saveTestimonial(testimonial);
    revalidatePath('/');
    revalidatePath('/testimonials');
    revalidatePath('/admin/testimonials');
    return { success: true, testimonial: saved };
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    console.error('Testimonial save failed', { id: testimonial.id, code });
    return { success: false, error: 'Could not save testimonial to the database. Check the production migration and admin access.' };
  }
}

// Admin Action: Delete testimonial
export async function deleteTestimonialAction(id: string) {
  await requireAdmin();
  try {
    const success = await db.deleteTestimonial(id);
    revalidatePath('/');
    revalidatePath('/testimonials');
    revalidatePath('/admin/testimonials');
    return { success };
  } catch (error) {
    console.error('Testimonial delete failed', error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unknown');
    return { success: false, error: 'Could not delete testimonial from the database.' };
  }
}
