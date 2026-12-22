"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";

const proseClassName =
  "campaign-md max-w-prose text-sm leading-relaxed text-mute break-words [overflow-wrap:anywhere] " +
  "[&_p]:m-0 [&_p+p]:mt-2 " +
  "[&_h1]:m-0 [&_h1]:mb-2 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-forest " +
  "[&_h2]:m-0 [&_h2]:mb-2 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-forest " +
  "[&_h3]:m-0 [&_h3]:mb-1.5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-forest " +
  "[&_ul]:m-0 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 " +
  "[&_ol]:m-0 [&_ol]:mt-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 " +
  "[&_li]:text-mute " +
  "[&_strong]:font-semibold [&_strong]:text-forest " +
  "[&_a]:font-semibold [&_a]:text-forest [&_a]:underline [&_a]:underline-offset-2 " +
  "[&_code]:rounded [&_code]:bg-forest/5 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-forest " +
  "[&_blockquote]:m-0 [&_blockquote]:mt-2 [&_blockquote]:rounded-xl [&_blockquote]:border [&_blockquote]:border-tan/40 [&_blockquote]:bg-tan-soft/30 [&_blockquote]:px-3 [&_blockquote]:py-2 [&_blockquote]:text-forest " +
  "[&_hr]:my-3 [&_hr]:border-forest/10 " +
  "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_table]:text-[12px] " +
  "[&_th]:border [&_th]:border-forest/10 [&_th]:bg-sage/20 [&_th]:px-2 [&_th]:py-1.5 [&_th]:font-semibold [&_th]:text-forest " +
  "[&_td]:border [&_td]:border-forest/10 [&_td]:px-2 [&_td]:py-1.5";

type Props = {
  source: string;
  className?: string;
};

/**
 * Safe Markdown for user-authored campaign descriptions.
 * react-markdown + rehype-sanitize (no raw HTML) + remark-gfm.
 */
export function CampaignMarkdown({ source, className }: Props) {
  const trimmed = source.trim();
  if (!trimmed) return null;

  return (
    <div className={[proseClassName, className].filter(Boolean).join(" ")}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children, ...rest }) => (
            <a
              {...rest}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {children}
            </a>
          ),
        }}
      >
        {trimmed}
      </ReactMarkdown>
    </div>
  );
}
