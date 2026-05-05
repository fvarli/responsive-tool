"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";

export type CopyShareLinkResult =
  | { ok: true }
  | { ok: false; error: string };

type CopyShareLinkButtonProps = {
  disabled: boolean;
  onCopy: () => Promise<CopyShareLinkResult>;
};

type Feedback =
  | { kind: "copied" }
  | { kind: "error"; msg: string }
  | null;

export function CopyShareLinkButton({
  disabled,
  onCopy,
}: CopyShareLinkButtonProps) {
  const [feedback, setFeedback] = useState<Feedback>(null);

  const handleClick = async () => {
    if (disabled) return;
    const result = await onCopy();
    if (result.ok) {
      setFeedback({ kind: "copied" });
      window.setTimeout(() => setFeedback(null), 1500);
    } else {
      setFeedback({ kind: "error", msg: result.error });
      window.setTimeout(() => setFeedback(null), 4000);
    }
  };

  return (
    <div className="relative inline-flex items-center gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        title={
          disabled
            ? "Submit a URL first"
            : "Copy a link that recreates this preview state"
        }
        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-neutral-900 px-3 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Icon name="link" size={12} />
        {feedback?.kind === "copied" ? "Copied!" : "Copy share link"}
      </button>
      <span
        title="Share links include the URL you're previewing — don't post publicly if it has tokens."
        aria-label="Share link privacy notice"
        className="inline-flex h-5 w-5 items-center justify-center rounded text-neutral-400 hover:text-neutral-700"
      >
        <Icon name="info" size={12} />
      </span>
      {feedback?.kind === "error" && (
        <span
          role="alert"
          className="absolute right-0 top-full z-50 mt-1 max-w-xs whitespace-normal rounded bg-red-50 px-2 py-1 text-[10px] text-red-700 shadow-sm"
        >
          {feedback.msg}
        </span>
      )}
    </div>
  );
}
