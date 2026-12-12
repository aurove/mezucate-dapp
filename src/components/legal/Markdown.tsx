import type { ReactNode } from "react";

/**
 * Minimal Markdown renderer for our own legal documents (docs/legal/*.md).
 * Supports: # ## ### headings, paragraphs, - lists, > notes, pipe tables,
 * **bold**, `code`, [links](url) and bare https:// URLs. No raw HTML.
 */

const INLINE =
  /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>)]+[^\s<>).,;:!?])/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (m[1] !== undefined) {
      out.push(<strong key={key++}>{m[1]}</strong>);
    } else if (m[2] !== undefined) {
      out.push(
        <code key={key++} className="text-[13px]">
          {m[2]}
        </code>,
      );
    } else if (m[3] !== undefined) {
      out.push(
        <a
          key={key++}
          href={m[4]}
          className="underline underline-offset-2"
          rel="noopener noreferrer"
        >
          {m[3]}
        </a>,
      );
    } else if (m[5] !== undefined) {
      out.push(
        <a
          key={key++}
          href={m[5]}
          className="underline underline-offset-2 break-words"
          rel="noopener noreferrer"
        >
          {m[5]}
        </a>,
      );
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function cells(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;
  let skippedTitle = false;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      if (level === 1 && !skippedTitle) {
        // The page supplies its own <h1>.
        skippedTitle = true;
      } else if (level <= 2) {
        blocks.push(
          <h2 key={k++} className="m-0 mt-8 mb-2 text-lg font-bold">
            {inline(h[2])}
          </h2>,
        );
      } else {
        blocks.push(
          <h3 key={k++} className="m-0 mt-5 mb-1.5 text-base font-bold">
            {inline(h[2])}
          </h3>,
        );
      }
      i++;
      continue;
    }

    if (line.trim().startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(cells(lines[i]));
        i++;
      }
      const [head, , ...body] = rows;
      blocks.push(
        <div key={k++} className="my-3 overflow-x-auto rounded-xl border border-forest/10">
          <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
            <thead className="bg-sage/20">
              <tr>
                {head.map((c, j) => (
                  <th key={j} className="px-3 py-2 font-semibold align-top">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, j) => (
                <tr key={j} className="border-t border-forest/10">
                  {r.map((c, n) => (
                    <td key={n} className="px-3 py-2 align-top text-mute">
                      {inline(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^- /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^- /.test(lines[i])) {
        items.push(lines[i].slice(2));
        i++;
      }
      blocks.push(
        <ul key={k++} className="m-0 my-2 pl-5 list-disc space-y-1 text-mute">
          {items.map((t, j) => (
            <li key={j}>{inline(t)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (line.startsWith(">")) {
      const text: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        text.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <p
          key={k++}
          className="m-0 my-3 rounded-xl border border-tan/40 bg-tan-soft/40 px-4 py-3 text-[13px] text-forest"
        >
          {inline(text.join(" "))}
        </p>,
      );
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s|- |>|\|)/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={k++} className="m-0 my-2 text-mute">
        {para.map((p, j) => (
          <span key={j}>
            {j > 0 ? <br /> : null}
            {inline(p)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="text-[15px] leading-relaxed text-forest">{blocks}</div>;
}
