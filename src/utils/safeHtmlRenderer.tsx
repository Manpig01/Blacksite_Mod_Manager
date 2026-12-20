import React from 'react';

const BLOCKED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'svg',
  'math',
  'meta',
  'link',
  'base',
  'template',
  'noscript',
]);

export function isSafeHttpUrl(rawHref: string | null | undefined): string | null {
  if (!rawHref || typeof rawHref !== 'string') return null;
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Pure-JS fallback sanitizer that strips dangerous blocks, event handlers,
 * unsafe protocols, and raw HTML tags into clean plain text.
 * Used both as a non-DOM fallback and for Node unit testing.
 */
export function sanitizeHtmlToPlainText(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  let text = rawHtml;
  // Remove blocked elements and their entire inner content
  for (const tag of BLOCKED_TAGS) {
    const blockRegex = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    text = text.replace(blockRegex, ' ');
    const selfClosingRegex = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    text = text.replace(selfClosingRegex, ' ');
  }
  // Convert block breaks to newlines before stripping remaining tags
  text = text.replace(/<\s*br\s*\/?>/gi, '\n');
  text = text.replace(/<\/\s*(p|div|li|h[1-6]|blockquote|pre)\s*>/gi, '\n');
  text = text.replace(/<[^>]+>/g, '');
  // Decode common HTML entities safely
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function renderDomNode(node: ChildNode, key: string): React.ReactNode {
  if (node.nodeType === 3) {
    return node.textContent;
  }

  if (node.nodeType !== 1) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (BLOCKED_TAGS.has(tag)) {
    return null;
  }

  const children = Array.from(el.childNodes)
    .map((child, idx) => renderDomNode(child, `${key}-${idx}`))
    .filter((child) => child !== null && child !== undefined);

  switch (tag) {
    case 'br':
      return <br key={key} />;
    case 'hr':
      return <hr key={key} className="border-[var(--border-subtle)] my-2" />;
    case 'p':
      return (
        <p key={key} className="mb-2 last:mb-0 leading-relaxed">
          {children}
        </p>
      );
    case 'div':
      return (
        <div key={key} className="mb-1.5 last:mb-0">
          {children}
        </div>
      );
    case 'strong':
    case 'b':
      return (
        <strong key={key} className="font-semibold text-[var(--text-primary)]">
          {children}
        </strong>
      );
    case 'em':
    case 'i':
      return (
        <em key={key} className="italic">
          {children}
        </em>
      );
    case 'u':
      return (
        <u key={key} className="underline">
          {children}
        </u>
      );
    case 'code':
      return (
        <code key={key} className="px-1 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--accent-bright)] font-mono text-[11px]">
          {children}
        </code>
      );
    case 'pre':
      return (
        <pre
          key={key}
          className="p-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-mono text-[11px] overflow-x-auto my-2"
        >
          {children}
        </pre>
      );
    case 'ul':
      return (
        <ul key={key} className="list-disc pl-4 space-y-1 my-1.5">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="list-decimal pl-4 space-y-1 my-1.5">
          {children}
        </ol>
      );
    case 'li':
      return <li key={key}>{children}</li>;
    case 'blockquote':
      return (
        <blockquote key={key} className="border-l-2 border-[var(--accent-border)] pl-3 italic text-[var(--text-secondary)] my-2">
          {children}
        </blockquote>
      );
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return (
        <h5 key={key} className="font-semibold text-[var(--text-primary)] mt-2.5 mb-1 text-xs">
          {children}
        </h5>
      );
    case 'a': {
      const safeHref = isSafeHttpUrl(el.getAttribute('href'));
      if (!safeHref) {
        return <span key={key}>{children}</span>;
      }
      return (
        <a
          key={key}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--accent-bright)] hover:underline break-words"
        >
          {children.length > 0 ? children : safeHref}
        </a>
      );
    }
    case 'span':
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
}

interface SafeHtmlContentProps {
  html: string;
  className?: string;
}

export const SafeHtmlContent: React.FC<SafeHtmlContentProps> = ({ html, className = '' }) => {
  const rendered = React.useMemo(() => {
    if (!html || typeof html !== 'string') return null;

    if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const nodes = Array.from(doc.body.childNodes)
          .map((node, idx) => renderDomNode(node, `safe-${idx}`))
          .filter((node) => node !== null && node !== undefined);
        if (nodes.length > 0) return nodes;
      } catch {
        // Fall through to plain text fallback
      }
    }

    const plain = sanitizeHtmlToPlainText(html);
    return plain.split('\n').map((line, idx) => (
      <p key={`plain-${idx}`} className="mb-1.5 last:mb-0">
        {line}
      </p>
    ));
  }, [html]);

  return <div className={className}>{rendered}</div>;
};
