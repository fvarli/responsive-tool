"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { EXAMPLE_URL } from "@/lib/constants";
import { Icon } from "@/components/ui/Icon";
import {
  clearRecentUrls,
  loadRecentUrls,
  type RecentUrl,
} from "@/lib/recentUrls";
import { isToolRunningLocally } from "@/lib/urlValidation";
import { UrlHistoryDropdown } from "./UrlHistoryDropdown";

type UrlInputProps = {
  draftUrl: string;
  onDraftChange: (value: string) => void;
  onSubmit: (override?: string) => void;
  validationError: string | null;
  shareNotice?: string | null;
  onDismissShareNotice?: () => void;
};

const SUBSCRIBE_NOOP = () => () => {};
const GET_IS_LOCAL_CLIENT = () => isToolRunningLocally();
const GET_IS_LOCAL_SERVER = () => false;

export function UrlInput({
  draftUrl,
  onDraftChange,
  onSubmit,
  validationError,
  shareNotice,
  onDismissShareNotice,
}: UrlInputProps) {
  const hasValue = draftUrl.length > 0;

  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [entries, setEntries] = useState<RecentUrl[]>([]);

  // SSR-safe local-dev detection without setState-in-effect.
  const isLocal = useSyncExternalStore(
    SUBSCRIBE_NOOP,
    GET_IS_LOCAL_CLIENT,
    GET_IS_LOCAL_SERVER,
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const listboxId = useId();
  const optionIdPrefix = useId();
  const getOptionId = (idx: number) => `${optionIdPrefix}-opt-${idx}`;

  // Close on outside mousedown.
  useEffect(() => {
    if (!historyOpen) return;
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [historyOpen]);

  const openHistory = () => {
    setEntries(loadRecentUrls());
    setActiveIndex(0);
    setHistoryOpen(true);
  };

  const closeHistory = () => setHistoryOpen(false);

  const selectFromHistory = (url: string) => {
    setHistoryOpen(false);
    onDraftChange(url);
    onSubmit(url);
    inputRef.current?.focus();
  };

  const handleClearHistory = () => {
    clearRecentUrls();
    setEntries([]);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (historyOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => Math.min(entries.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter") {
        const entry = entries[activeIndex];
        if (entry) {
          e.preventDefault();
          selectFromHistory(entry.url);
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeHistory();
      } else if (e.key === "Tab") {
        closeHistory();
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      openHistory();
    }
  };

  return (
    <div className="bg-white">
      <div className="mx-auto max-w-6xl px-6 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (historyOpen) {
              const entry = entries[activeIndex];
              if (entry) {
                selectFromHistory(entry.url);
                return;
              }
            }
            onSubmit();
          }}
          className="flex items-center gap-3"
        >
          <div ref={containerRef} className="relative flex-1">
            <input
              ref={inputRef}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={draftUrl}
              onChange={(e) => {
                onDraftChange(e.target.value);
                if (historyOpen) closeHistory();
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Paste a public URL (https://example.com)"
              role="combobox"
              aria-label="Public URL to preview"
              aria-invalid={validationError !== null}
              aria-describedby={validationError ? "url-error" : undefined}
              aria-expanded={historyOpen}
              aria-controls={historyOpen ? listboxId : undefined}
              aria-activedescendant={
                historyOpen && entries.length > 0
                  ? getOptionId(activeIndex)
                  : undefined
              }
              className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 pr-16 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
            />
            {hasValue && (
              <button
                type="button"
                onClick={() => onDraftChange("")}
                aria-label="Clear URL"
                className="absolute right-9 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
              >
                <Icon name="x" size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={() => (historyOpen ? closeHistory() : openHistory())}
              aria-label={
                historyOpen ? "Close recent URLs" : "Show recent URLs"
              }
              aria-expanded={historyOpen}
              aria-controls={historyOpen ? listboxId : undefined}
              className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            >
              <Icon name="chevron-down" size={14} />
            </button>
            {historyOpen && (
              <UrlHistoryDropdown
                entries={entries}
                activeIndex={activeIndex}
                listboxId={listboxId}
                getOptionId={getOptionId}
                onSelect={selectFromHistory}
                onClear={handleClearHistory}
              />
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
          <p id="url-error" role="alert" className="mt-2 text-xs text-red-600">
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
        {isLocal && (
          <p className="mt-1 text-[11px] text-neutral-500">
            Localhost previews are enabled because Responsive Tool is running
            locally.
          </p>
        )}
        {shareNotice && (
          <p className="mt-1 flex items-center gap-2 text-[11px] text-amber-700">
            <span className="flex-1">{shareNotice}</span>
            {onDismissShareNotice && (
              <button
                type="button"
                onClick={onDismissShareNotice}
                aria-label="Dismiss share-link notice"
                className="inline-flex h-4 w-4 items-center justify-center rounded text-amber-700 hover:bg-amber-100"
              >
                <Icon name="x" size={10} />
              </button>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
