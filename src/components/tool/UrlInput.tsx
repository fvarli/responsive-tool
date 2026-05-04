"use client";

import { EXAMPLE_URL } from "@/lib/constants";
import { Icon } from "@/components/ui/Icon";

type UrlInputProps = {
  draftUrl: string;
  onDraftChange: (value: string) => void;
  onSubmit: (override?: string) => void;
  validationError: string | null;
};

export function UrlInput({
  draftUrl,
  onDraftChange,
  onSubmit,
  validationError,
}: UrlInputProps) {
  const hasValue = draftUrl.length > 0;

  return (
    <div className="bg-white">
      <div className="mx-auto max-w-6xl px-6 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="flex items-center gap-3"
        >
          <div className="relative flex-1">
            <input
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={draftUrl}
              onChange={(e) => onDraftChange(e.target.value)}
              placeholder="Paste a public URL (https://example.com)"
              aria-label="Public URL to preview"
              aria-invalid={validationError !== null}
              aria-describedby={validationError ? "url-error" : undefined}
              className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 pr-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
            />
            {hasValue && (
              <button
                type="button"
                onClick={() => onDraftChange("")}
                aria-label="Clear URL"
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex h-10 items-center rounded-md bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
          >
            Preview
          </button>
        </form>
        {validationError ? (
          <p
            id="url-error"
            role="alert"
            className="mt-2 text-xs text-red-600"
          >
            {validationError}
          </p>
        ) : !hasValue ? (
          <p className="mt-2 text-xs text-neutral-500">
            Try{" "}
            <button
              type="button"
              onClick={() => {
                onDraftChange(EXAMPLE_URL);
                onSubmit(EXAMPLE_URL);
              }}
              className="font-mono text-neutral-700 underline decoration-dotted underline-offset-2 transition-colors hover:text-neutral-900"
            >
              {EXAMPLE_URL}
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
