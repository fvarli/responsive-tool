"use client";

import { Icon } from "@/components/ui/Icon";
import { formatRelativeTime, type RecentUrl } from "@/lib/recentUrls";

type UrlHistoryDropdownProps = {
  entries: RecentUrl[];
  activeIndex: number;
  listboxId: string;
  getOptionId: (index: number) => string;
  onSelect: (url: string) => void;
  onClear: () => void;
};

export function UrlHistoryDropdown({
  entries,
  activeIndex,
  listboxId,
  getOptionId,
  onSelect,
  onClear,
}: UrlHistoryDropdownProps) {
  return (
    <div
      className="absolute left-0 right-0 top-full z-50 mt-1 rounded-md border border-neutral-200 bg-white shadow-lg"
      role="presentation"
    >
      {entries.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-neutral-500">
          No recent URLs yet.
        </div>
      ) : (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Recent URLs"
          className="max-h-72 overflow-auto py-1"
        >
          {entries.map((entry, idx) => {
            const isActive = idx === activeIndex;
            return (
              <li
                key={entry.url}
                id={getOptionId(idx)}
                role="option"
                aria-selected={isActive}
                title={entry.url}
                onMouseDown={(e) => {
                  // Prevent input blur before click handler runs.
                  e.preventDefault();
                }}
                onClick={() => onSelect(entry.url)}
                className={[
                  "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs",
                  isActive
                    ? "bg-neutral-100 text-neutral-900"
                    : "text-neutral-700 hover:bg-neutral-50",
                ].join(" ")}
              >
                <span className="truncate font-mono">{entry.url}</span>
                <span className="shrink-0 text-[10px] text-neutral-400">
                  {formatRelativeTime(entry.lastUsedAt)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-3 py-2">
        <p className="text-[10px] text-neutral-400">
          Recent URLs are saved locally in your browser.
        </p>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClear}
          disabled={entries.length === 0}
          className="inline-flex items-center gap-1 rounded text-[11px] font-medium text-neutral-600 transition-colors hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="x" size={12} />
          Clear history
        </button>
      </div>
    </div>
  );
}
