"use client";

type UrlInputProps = {
  draftUrl: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  validationError: string | null;
};

export function UrlInput({
  draftUrl,
  onDraftChange,
  onSubmit,
  validationError,
}: UrlInputProps) {
  return (
    <div className="border-b border-neutral-200 bg-white">
      <div className="mx-auto max-w-6xl px-6 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="flex items-center gap-3"
        >
          <input
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={draftUrl}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder="Paste a public URL (https://…)"
            aria-label="Public URL to preview"
            aria-invalid={validationError !== null}
            aria-describedby={validationError ? "url-error" : undefined}
            className="h-10 flex-1 rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
          />
          <button
            type="submit"
            className="inline-flex h-10 items-center rounded-md bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
          >
            Preview
          </button>
        </form>
        {validationError && (
          <p
            id="url-error"
            role="alert"
            className="mt-2 text-xs text-red-600"
          >
            {validationError}
          </p>
        )}
      </div>
    </div>
  );
}
