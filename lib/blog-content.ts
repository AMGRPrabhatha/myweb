import type { BlogPost } from './types';

export function splitBlogContent(content: string[]): { kind: 'paragraph' | 'heading'; level: number; text: string }[] {
  // React renders all text escaped. Deliberately support headings/paragraphs only,
  // with no HTML parsing, arbitrary links, or dangerouslySetInnerHTML.
  return content.flatMap(part => part.replace(/\r\n?/g, '\n').split(/\n\s*\n/)).flatMap(part => {
    const blocks: { kind: 'paragraph' | 'heading'; level: number; text: string }[] = [];
    let lines: string[] = [];
    const flush = () => {
      if (lines.length) blocks.push({ kind: 'paragraph', level: 0, text: lines.join('\n').trim() });
      lines = [];
    };
    for (const line of part.split('\n')) {
      const heading = /^(#{1,6})\s+(.+)$/.exec(line.trim());
      if (heading) {
        flush();
        blocks.push({ kind: 'heading', level: Math.max(2, heading[1].length), text: heading[2] });
      } else if (line.trim()) lines.push(line);
    }
    flush();
    return blocks;
  });
}

export function validBlogImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s\\]/.test(value)) return false;
  if (/^\/[^/]/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password; }
  catch { return false; }
}

export function validateBlogPost(post: BlogPost): string | null {
  if (!post || typeof post !== 'object') return 'Invalid article data.';
  const required = [post.title, post.excerpt, post.category, post.categorySlug, post.readTime, post.publishedAt, post.author?.name, post.author?.role];
  if (required.some(value => typeof value !== 'string' || !value.trim())) return 'Title, excerpt, category, author, date, and read time are required.';
  if (typeof post.id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(post.id)) return 'Invalid article ID. Reload the editor and try again.';
  if (typeof post.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || post.slug.length > 200) return 'Use a URL slug with lowercase letters, numbers, and single hyphens (up to 200 characters).';
  if (post.title.length > 300 || post.excerpt.length > 2000) return 'Keep the title under 300 characters and the excerpt under 2,000 characters.';
  if (!Array.isArray(post.content) || !post.content.length || post.content.some(p => typeof p !== 'string' || !p.trim()) || post.content.join('\n').length > 200000) return 'Enter article body text (up to 200,000 characters).';
  if (!validBlogImageUrl(post.coverImage) || !validBlogImageUrl(post.author?.avatar)) return 'Use a permanent HTTPS image URL or a local image path for the cover and author avatar.';
  if (!Array.isArray(post.tags) || post.tags.length > 50 || post.tags.some(t => typeof t !== 'string' || t.length > 100)) return 'Use up to 50 tags, each under 100 characters.';
  return null;
}
