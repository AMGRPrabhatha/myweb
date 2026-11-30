import * as blogDb from './blog-db';
import * as leadDb from './lead-db';
import * as projectDb from './project-db';
import * as testimonialDb from './testimonial-db';
import { initialPlans, initialSiteSettings } from './sample-data';
import { Lead, LeadNote, NotificationJob, Plan, Project, SiteSettings, Testimonial } from './types';

/**
 * Existing local store for non-project public content.
 * Blog articles, projects, testimonials, enquiries, and notification jobs use Supabase below.
 */
class LocalDatabaseStore {
  private plans: Plan[] = [...initialPlans];
  private settings: SiteSettings = { ...initialSiteSettings };

  // Plans
  async getPlans(category?: string): Promise<Plan[]> {
    let result = this.plans.filter(p => p.status === 'published');
    if (category) {
      result = result.filter(p => p.category === category);
    }
    return result.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async getAllPlans(): Promise<Plan[]> {
    return [...this.plans].sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async getPlanById(id: string): Promise<Plan | null> {
    return this.plans.find(p => p.id === id || p.slug === id) || null;
  }

  async savePlan(plan: Plan): Promise<Plan> {
    const idx = this.plans.findIndex(p => p.id === plan.id);
    if (idx >= 0) {
      this.plans[idx] = { ...plan };
    } else {
      this.plans.push(plan);
    }
    return plan;
  }

  // Site Settings
  async getSettings(): Promise<SiteSettings> {
    return { ...this.settings };
  }

  async updateSettings(newSettings: Partial<SiteSettings>): Promise<SiteSettings> {
    this.settings = { ...this.settings, ...newSettings };
    return { ...this.settings };
  }


}

// Global singleton for in-memory store so it persists during hot-reloads and dev server requests
const globalForDb = globalThis as unknown as { localStore?: LocalDatabaseStore };
// Keep the live dev store while applying updated content methods after hot reloads.
if (globalForDb.localStore) {
  Object.setPrototypeOf(globalForDb.localStore, LocalDatabaseStore.prototype);
}
export const localDb = globalForDb.localStore || new LocalDatabaseStore();
if (process.env.NODE_ENV !== 'production') globalForDb.localStore = localDb;

// Unified Data Access API
export const db = {
  getProjects: async (filter?: { category?: string; status?: 'draft' | 'published' }) => {
    return projectDb.getProjects(filter);
  },
  getProjectBySlug: async (slug: string) => {
    return projectDb.getProjectBySlug(slug);
  },
  saveProject: async (project: Project) => {
    return projectDb.saveProject(project);
  },
  deleteProject: async (id: string) => {
    return projectDb.deleteProject(id);
  },
  getPlans: async (category?: string) => {
    return localDb.getPlans ? localDb.getPlans(category) : initialPlans;
  },
  getAllPlans: async () => {
    return localDb.getAllPlans ? localDb.getAllPlans() : initialPlans;
  },
  getPlanById: async (id: string) => {
    return localDb.getPlanById ? localDb.getPlanById(id) : (initialPlans.find(p => p.id === id) || null);
  },
  savePlan: async (plan: Plan) => {
    return localDb.savePlan(plan);
  },
  getSettings: async () => {
    return localDb.getSettings ? localDb.getSettings() : initialSiteSettings;
  },
  updateSettings: async (settings: Partial<SiteSettings>) => {
    return localDb.updateSettings(settings);
  },
  saveLeadWithJob: async (leadData: Omit<Lead, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => {
    return leadDb.saveLeadWithJob(leadData);
  },
  getLeads: async (filter?: { status?: string; search?: string }) => {
    return leadDb.getLeads(filter);
  },
  getLeadById: async (id: string) => {
    return leadDb.getLeadById(id);
  },
  updateLeadStatus: async (id: string, status: Lead['status']) => {
    return leadDb.updateLeadStatus(id, status);
  },
  getLeadNotes: async (leadId: string) => {
    return leadDb.getLeadNotes(leadId);
  },
  addLeadNote: async (noteData: Omit<LeadNote, 'id' | 'createdAt'>) => {
    return leadDb.addLeadNote(noteData);
  },
  getNotificationJobs: async () => {
    return leadDb.getNotificationJobs();
  },
  updateNotificationJob: async (id: string, update: Partial<NotificationJob>) => {
    return leadDb.updateNotificationJob(id, update);
  },
  getBlogListing: blogDb.getBlogListing,
  getAllBlogPosts: blogDb.getAllBlogPosts,
  getBlogPostBySlug: blogDb.getBlogPostBySlug,
  getBlogPostById: blogDb.getBlogPostById,
  saveBlogPost: blogDb.saveBlogPost,
  deleteBlogPost: blogDb.deleteBlogPost,
  getAllTestimonials: async () => {
    return testimonialDb.getAllTestimonials();
  },
  getPublishedTestimonials: async () => {
    return testimonialDb.getPublishedTestimonials();
  },
  getTestimonialById: async (id: string) => {
    return testimonialDb.getTestimonialById(id);
  },
  saveTestimonial: async (testimonial: Testimonial) => {
    return testimonialDb.saveTestimonial(testimonial);
  },
  deleteTestimonial: async (id: string) => {
    return testimonialDb.deleteTestimonial(id);
  }
};
