'use client';

import { Fragment, ReactNode, useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import sql from 'highlight.js/lib/languages/sql';
import java from 'highlight.js/lib/languages/java';
import 'highlight.js/styles/github-dark.css';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('java', java);

/** Inline markdown: `code`, **bold**, *italic* / _italic_, ~~strike~~, links, @/# mentions. */
const INLINE_REGEX =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(_[^_\n]+_)|(~~[^~\n]+~~)|(https?:\/\/[^\s<>"']+)|(@[a-zA-Z0-9_.-]+|#[a-z0-9-]+)/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let i = 0;

  for (const match of text.matchAll(INLINE_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) nodes.push(text.slice(lastIndex, idx));
    const token = match[0];
    const key = `${keyPrefix}-${i++}`;

    if (token.startsWith('`')) {
      nodes.push(
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>);
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key}>{renderInline(token.slice(2, -2), key)}</del>);
    } else if (token.startsWith('*') || token.startsWith('_')) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
    } else if (token.startsWith('http')) {
      nodes.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2 hover:opacity-80"
        >
          {token}
        </a>,
      );
    } else {
      // @mention / #channel
      nodes.push(
        <span key={key} className="rounded bg-primary/15 px-0.5 font-medium text-primary">
          {token}
        </span>,
      );
    }
    lastIndex = idx + token.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function CodeBlock({ lang, code }: { lang: string | null; code: string }) {
  const html = useMemo(() => {
    try {
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang }).value;
      }
      return hljs.highlightAuto(code.slice(0, 5000)).value;
    } catch {
      return null;
    }
  }, [lang, code]);

  return (
    <pre className="my-1 overflow-x-auto rounded-md border bg-zinc-900 p-3 text-[13px] leading-relaxed text-zinc-100">
      {html ? (
        <code dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <code>{code}</code>
      )}
    </pre>
  );
}

/**
 * Renders chat-flavored markdown: fenced code blocks, > quotes, and inline
 * marks. Content is stored as markdown text produced by the rich editor.
 */
export function Markdown({ content }: { content: string }) {
  // Split into fenced code blocks and everything else
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <>
      {segments.map((segment, si) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const newline = inner.indexOf('\n');
          const lang = newline > -1 ? inner.slice(0, newline).trim() || null : null;
          const code = newline > -1 ? inner.slice(newline + 1) : inner;
          return <CodeBlock key={si} lang={lang} code={code.replace(/\n$/, '')} />;
        }
        if (!segment) return null;

        // Group quote lines, render others inline
        const lines = segment.split('\n');
        return (
          <Fragment key={si}>
            {lines.map((line, li) => {
              const isLast = li === lines.length - 1;
              if (line.startsWith('> ')) {
                return (
                  <span key={li} className="my-0.5 block border-l-2 border-muted-foreground/40 pl-2 text-muted-foreground">
                    {renderInline(line.slice(2), `${si}-${li}`)}
                  </span>
                );
              }
              return (
                <Fragment key={li}>
                  {renderInline(line, `${si}-${li}`)}
                  {!isLast && <br />}
                </Fragment>
              );
            })}
          </Fragment>
        );
      })}
    </>
  );
}
