import { splitBlogContent } from '@/lib/blog-content';

export default function BlogBody({ content }: { content: string[] }) {
  return <div className="space-y-6">{splitBlogContent(content).map((block, index) => {
    if (block.kind === 'paragraph') return <p key={index} className="leading-relaxed whitespace-pre-line">{block.text}</p>;
    const Heading = `h${block.level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
    return <Heading key={index} className={`font-bold text-ink leading-tight ${block.level === 2 ? 'text-2xl' : 'text-xl'}`}>{block.text}</Heading>;
  })}</div>;
}
