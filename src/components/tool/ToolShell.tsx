const DEVICE_PLACEHOLDERS = ["Mobile", "Tablet", "Desktop"] as const;

export function ToolShell() {
  return (
    <main className="flex flex-1 flex-col">
      <div className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <input
            type="text"
            disabled
            placeholder="Paste a public URL (https://…)"
            aria-label="URL input (disabled — preview logic not yet implemented)"
            className="h-10 flex-1 rounded-md border border-neutral-300 bg-neutral-50 px-3 text-sm text-neutral-500 placeholder:text-neutral-400"
          />
          <button
            type="button"
            disabled
            className="inline-flex h-10 items-center rounded-md bg-neutral-900 px-4 text-sm font-medium text-white opacity-50"
          >
            Preview
          </button>
        </div>
      </div>

      <div className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-6 py-3">
          <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
            Devices
          </span>
          {DEVICE_PLACEHOLDERS.map((label) => (
            <button
              key={label}
              type="button"
              disabled
              className="inline-flex h-8 items-center rounded-full border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-600 opacity-60"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 bg-neutral-50">
        <div className="mx-auto flex h-full max-w-6xl flex-col items-center justify-center px-6 py-24 text-center">
          <h2 className="text-xl font-semibold text-neutral-900">
            Preview any URL across devices
          </h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-neutral-600">
            The preview workspace will appear here. Paste a public URL above to
            get started.
          </p>
          <p className="mt-8 text-xs uppercase tracking-wide text-neutral-400">
            Phase 1A — Shell only · iframe preview lands in Phase 1B
          </p>
        </div>
      </div>
    </main>
  );
}
