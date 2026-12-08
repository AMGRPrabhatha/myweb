import type { BlogPost } from './types';

export type BlogBlock =
  | { kind: 'paragraph' | 'heading' | 'quote'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: string[] };

/** A small Markdown subset. Existing array entries remain paragraph boundaries. */
export function splitBlogContent(content: string[]): BlogBlock[] {
  const blocks: BlogBlock[] = [];
  let headingLevel = 1;
  for (const part of content) {
    const lines = part.replace(/\r\n?/g, '\n').split('\n');
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length) blocks.push({ kind: 'paragraph', level: 0, text: paragraph.join('\n') });
      paragraph = [];
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const heading = /^(#{1,6})\s+(.+)$/.exec(line);
      const bullet = /^[-+*]\s+(.+)$/.exec(line);
      const number = /^(\d{1,9})[.)]\s+(.+)$/.exec(line);
      // A solitary numbered paragraph could be a legacy section title or prose.
      // Require adjacent numbered items before interpreting it as a list.
      const numberedList = number && /^\d{1,9}[.)]\s+/.test((lines[i + 1] ?? '').trim());
      if (!line) { flush(); continue; }
      if (heading) {
        flush();
        headingLevel = Math.min(Math.max(2, heading[1].length), headingLevel + 1);
        blocks.push({ kind: 'heading', level: headingLevel, text: heading[2] });
      } else if (bullet || numberedList) {
        flush();
        const ordered = !!numberedList;
        const pattern = ordered ? /^\d{1,9}[.)]\s+(.+)$/ : /^[-+*]\s+(.+)$/;
        const items: string[] = [];
        while (i < lines.length) {
          const item = pattern.exec(lines[i].trim());
          if (!item) break;
          items.push(item[1]); i++;
        }
        i--;
        blocks.push({ kind: 'list', ordered, start: ordered ? Number(number![1]) : 1, items });
      } else if (/^>\s?/.test(line)) {
        flush();
        const quote: string[] = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          quote.push(lines[i].trim().replace(/^>\s?/, '')); i++;
        }
        i--;
        blocks.push({ kind: 'quote', level: 0, text: quote.join('\n') });
      } else paragraph.push(line);
    }
    flush();
  }
  return blocks;
}

/** No HTML parsing, protocol-relative URLs, script schemes, or control characters. */
export function safeBlogLink(value: string): boolean {
  if (!value || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  if (/^\/(?!\/)/.test(value) || /^#[^#]/.test(value)) return true;
  try {
    const url = new URL(value);
    return ((url.protocol === 'https:' || url.protocol === 'http:') && !!url.hostname && !url.username && !url.password)
      || (url.protocol === 'mailto:' && !!url.pathname && !url.search);
  } catch { return false; }
}

export type BlogInline = string | { kind: 'strong' | 'em' | 'link' | 'code'; children: BlogInline[]; href?: string };

/** Bounded nesting; all output is rendered as escaped React text and elements. */
export function parseBlogInline(text: string, depth = 0): BlogInline[] {
  if (depth >= 4) return [text];
  const result: BlogInline[] = [];
  let plain = '';
  const closingPositions = new Map<string, number>();
  const nextClosing = (delimiter: string, from: number) => {
    const cached = closingPositions.get(delimiter);
    if (cached !== undefined && (cached === -1 || cached >= from)) return cached;
    const position = text.indexOf(delimiter, from);
    closingPositions.set(delimiter, position);
    return position;
  };
  const flush = () => { if (plain) result.push(plain); plain = ''; };
  for (let i = 0; i < text.length;) {
    if (text[i] === '\\' && /[\\*_[\]()`]/.test(text[i + 1] ?? '')) {
      plain += text[i + 1]; i += 2; continue;
    }
    if (text[i] === '[') {
      const middle = nextClosing('](', i + 1);
      const end = middle >= 0 ? nextClosing(')', middle + 2) : -1;
      if (middle > i + 1 && end > middle + 2 && end - i <= 4096) {
        const href = text.slice(middle + 2, end);
        if (safeBlogLink(href)) {
          flush(); result.push({ kind: 'link', href, children: parseBlogInline(text.slice(i + 1, middle), depth + 1) });
          i = end + 1; continue;
        }
      }
    }
    const delimiter = text.startsWith('**', i) ? '**' : text.startsWith('__', i) ? '__'
      : ['*', '_', '`'].includes(text[i]) ? text[i] : '';
    // An underscore inside a word is ordinary text (e.g. an API field name).
    if (delimiter && !(delimiter.includes('_') && /\w/.test(text[i - 1] ?? ''))) {
      const end = nextClosing(delimiter, i + delimiter.length);
      const inner = end >= 0 ? text.slice(i + delimiter.length, end) : '';
      if (inner && !/^\s|\s$/.test(inner)) {
        flush(); result.push({ kind: delimiter === '`' ? 'code' : delimiter.length === 2 ? 'strong' : 'em',
          children: delimiter === '`' ? [inner] : parseBlogInline(inner, depth + 1) });
        i = end + delimiter.length; continue;
      }
    }
    plain += text[i++];
  }
  flush(); return result;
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

export type BlogFormat = 'h2' | 'h3' | 'paragraph' | 'bold' | 'italic' | 'bullets' | 'numbers' | 'link' | 'quote';

/** Only transforms the selected text/lines when an author clicks a toolbar button. */
export function formatBlogSelection(value: string, start: number, end: number, format: BlogFormat) {
  let from = start, to = end;
  const block = ['h2', 'h3', 'paragraph', 'bullets', 'numbers', 'quote'].includes(format);
  if (block) {
    from = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
    const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
    const newline = value.indexOf('\n', last);
    to = newline < 0 ? value.length : newline;
  }
  const selected = value.slice(from, to);
  let replacement: string;
  if (block) {
    const prefixes: Partial<Record<BlogFormat, string>> = { h2: '## ', h3: '### ', quote: '> ', bullets: '- ' };
    const lines = (selected || (format === 'numbers' ? 'First item\nSecond item' : 'Text')).split('\n');
    replacement = lines.map((line, index) => {
      const clean = line.replace(/^(?:#{1,6}\s+|[-+*]\s+|\d+[.)]\s+|>\s?)/, '');
      if (!clean.trim()) return line;
      return (format === 'numbers' ? `${index + 1}. ` : prefixes[format] ?? '') + clean;
    }).join('\n');
  } else {
    const text = selected || (format === 'link' ? 'Descriptive link text' : 'Text');
    replacement = format === 'link' ? `[${text}](https://example.com)` : format === 'bold' ? `**${text}**` : `*${text}*`;
  }
  return { value: value.slice(0, from) + replacement + value.slice(to), start: from, end: from + replacement.length };
}
