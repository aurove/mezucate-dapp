"use client";

import { useId, useState } from "react";
import { CampaignMarkdown } from "./CampaignMarkdown";

type Mode = "write" | "preview";

type Props = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  rows?: number;
  placeholder?: string;
};

/**
 * Campaign description editor with Write / Preview tabs (GitHub-style).
 * Preview uses the same sanitized Markdown renderer as campaign detail.
 */
export function MarkdownDescriptionField({
  value,
  onChange,
  label = "Description",
  rows = 6,
  placeholder = "Describe the brief, platforms, and proof requirements. Markdown supported.",
}: Props) {
  const [mode, setMode] = useState<Mode>("write");
  const fieldId = useId();
  const writeId = `${fieldId}-write`;
  const previewId = `${fieldId}-preview`;

  return (
    <div className="flex flex-col gap-2 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={writeId} className="mono-label text-tan">
          {label}
        </label>
        <div
          role="tablist"
          aria-label="Description editor mode"
          className="inline-flex rounded-full border border-forest/12 bg-cream p-0.5"
        >
          <button
            type="button"
            role="tab"
            id={`${fieldId}-tab-write`}
            aria-selected={mode === "write"}
            aria-controls={writeId}
            onClick={() => setMode("write")}
            className={
              mode === "write"
                ? "min-h-8 rounded-full bg-white px-3 text-[12px] font-semibold text-forest shadow-sm"
                : "min-h-8 rounded-full px-3 text-[12px] font-semibold text-mute hover:text-forest"
            }
          >
            Write
          </button>
          <button
            type="button"
            role="tab"
            id={`${fieldId}-tab-preview`}
            aria-selected={mode === "preview"}
            aria-controls={previewId}
            onClick={() => setMode("preview")}
            className={
              mode === "preview"
                ? "min-h-8 rounded-full bg-white px-3 text-[12px] font-semibold text-forest shadow-sm"
                : "min-h-8 rounded-full px-3 text-[12px] font-semibold text-mute hover:text-forest"
            }
          >
            Preview
          </button>
        </div>
      </div>

      {mode === "write" ? (
        <textarea
          id={writeId}
          role="tabpanel"
          aria-labelledby={`${fieldId}-tab-write`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          placeholder={placeholder}
          className="min-h-[140px] resize-y rounded-xl border border-forest/12 bg-cream px-3.5 py-3 font-mono text-sm text-forest outline-none focus:border-forest/30"
        />
      ) : (
        <div
          id={previewId}
          role="tabpanel"
          aria-labelledby={`${fieldId}-tab-preview`}
          className="min-h-[140px] rounded-xl border border-forest/12 bg-cream px-3.5 py-3"
        >
          {value.trim() ? (
            <CampaignMarkdown source={value} />
          ) : (
            <p className="m-0 text-sm text-mute">Nothing to preview yet.</p>
          )}
        </div>
      )}

      <p className="m-0 text-[11px] text-mute">
        Markdown is supported. Links open in a new tab; HTML is stripped for
        safety.
      </p>
    </div>
  );
}
