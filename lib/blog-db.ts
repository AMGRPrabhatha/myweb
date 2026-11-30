import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { unstable_noStore as noStore } from 'next/cache';
import { createAdminSessionClient } from './admin-auth';
import { initialBlogPosts } from './sample-data';
import type { BlogPost } from './types';

export type BlogRow = {
  id: string; slug: string; title: string; excerpt: string; content: string[];
  category: string; category_slug: string; read_time: string; published_at: string;
  cover_image: string; author: BlogPost['author']; tags: string[];
};

function fromRow(row: BlogRow): BlogPost {
  return {
    id: row.id, slug: row.slug, title: row.title, excerpt: row.excerpt, content: row.content,
    category: row.category, categorySlug: row.category_slug, readTime: row.read_time,
    publishedAt: row.published_at, coverImage: row.cover_image, author: row.author, tags: row.tags,
  };
}

function publicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Blog database is not configured.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function isMissingBlogTable(error: { code?: string }) {
  return error.code === 'PGRST205' || error.code === '42P01';
}

let missingTableLogged = false;
function bundledPosts(): BlogPost[] {
  if (!missingTableLogged) {
    console.warn('Blog table is unavailable. Serving bundled articles read-only; apply 20261130_blog_posts.sql.');
    missingTableLogged = true;
  }
  // A fallback read must never let callers mutate the bundled originals.
  return structuredClone(initialBlogPosts);
}

// Every saved article is published: the existing editor has no draft workflow.
// Page through Supabase's row cap so the article list never silently truncates.
export async function getBlogListing(): Promise<{ posts: BlogPost[]; source: 'database' | 'bundled' }> {
  noStore();
  const client = publicClient();
  const posts: BlogPost[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from('blog_posts').select('*')
      .order('created_at', { ascending: false }).order('id').range(offset, offset + 499);
    if (error) {
      if (isMissingBlogTable(error)) return { posts: bundledPosts(), source: 'bundled' };
      throw error;
    }
    posts.push(...((data ?? []) as BlogRow[]).map(fromRow));
    if (!data || data.length < 500) {
      missingTableLogged = false;
      return { posts, source: 'database' };
    }
  }
}

export async function getAllBlogPosts(): Promise<BlogPost[]> {
  return (await getBlogListing()).posts;
}

export async function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  noStore();
  const { data, error } = await publicClient().from('blog_posts').select('*').eq('slug', slug).maybeSingle();
  if (error) {
    if (isMissingBlogTable(error)) return bundledPosts().find(post => post.slug === slug) ?? null;
    throw error;
  }
  return data ? fromRow(data as BlogRow) : null;
}

export async function getBlogPostById(id: string): Promise<BlogPost | null> {
  noStore();
  const { data, error } = await publicClient().from('blog_posts').select('*').eq('id', id).maybeSingle();
  if (error) {
    if (isMissingBlogTable(error)) return bundledPosts().find(post => post.id === id) ?? null;
    throw error;
  }
  return data ? fromRow(data as BlogRow) : null;
}

export async function saveBlogPost(post: BlogPost, isNew = false): Promise<BlogPost> {
  const client = createAdminSessionClient();
  if (!client) throw new Error('Blog database is not configured.');
  const row = {
    id: post.id, slug: post.slug, title: post.title, excerpt: post.excerpt, content: post.content,
    category: post.category, category_slug: post.categorySlug, read_time: post.readTime,
    published_at: post.publishedAt, cover_image: post.coverImage, author: post.author, tags: post.tags,
    updated_at: new Date().toISOString(),
  };
  // Explicit insert/update avoids silently overwriting an existing record on create
  // or recreating a deleted record on edit. SELECT verifies the write returned a row.
  const query = isNew ? client.from('blog_posts').insert(row)
    : client.from('blog_posts').update(row).eq('id', post.id);
  const { data, error } = await query.select('*').single();
  if (error) throw error;
  if (!data) throw new Error('The database did not return the saved article.');
  return fromRow(data as BlogRow);
}

export async function deleteBlogPost(id: string): Promise<boolean> {
  const client = createAdminSessionClient();
  if (!client) throw new Error('Blog database is not configured.');
  const { data, error } = await client.from('blog_posts').delete().eq('id', id).select('id');
  if (error) throw error;
  return Boolean(data?.length);
}
