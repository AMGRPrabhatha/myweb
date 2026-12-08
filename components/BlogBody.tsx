import { Fragment, type ReactNode } from 'react';
import { parseBlogInline, splitBlogContent, type BlogInline } from '@/lib/blog-content';
import styles from './BlogBody.module.css';

function inline(nodes: BlogInline[], insideLink = false): ReactNode {
  return nodes.map((node, index) => {
    if (typeof node === 'string') return node;
    const children = inline(node.children, insideLink || node.kind === 'link');
    if (node.kind === 'strong') return <strong key={index}>{children}</strong>;
    if (node.kind === 'em') return <em key={index}>{children}</em>;
    if (node.kind === 'code') return <code key={index}>{children}</code>;
    return insideLink ? <Fragment key={index}>{children}</Fragment> : <a key={index} href={node.href}>{children}</a>;
  });
}

export default function BlogBody({ content }: { content: string[] }) {
  return <div className={styles.body}>{splitBlogContent(content).map((block, index) => {
    if (block.kind === 'list') {
      const items = block.items.map((item, i) => <li key={i}>{inline(parseBlogInline(item))}</li>);
      return block.ordered ? <ol key={index} start={block.start}>{items}</ol> : <ul key={index}>{items}</ul>;
    }
    const text = inline(parseBlogInline(block.text));
    if (block.kind === 'paragraph') return <p key={index}>{text}</p>;
    if (block.kind === 'quote') return <blockquote key={index}><p>{text}</p></blockquote>;
    const Heading = `h${block.level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
    return <Heading key={index} id={`article-section-${index + 1}`}>{text}</Heading>;
  })}</div>;
}
