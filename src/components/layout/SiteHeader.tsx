import Link from "next/link";
import { ROUTES, SITE } from "@/lib/constants";

type SiteHeaderProps = {
  variant?: "marketing" | "tool";
};

export function SiteHeader({ variant = "marketing" }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-neutral-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-6">
        <Link
          href={ROUTES.home}
          className="text-base font-semibold tracking-tight text-neutral-900"
        >
          {SITE.name}
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-2">
          {variant === "marketing" ? (
            <Link
              href={ROUTES.app}
              className="inline-flex h-9 items-center rounded-md bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
            >
              Open the tool
            </Link>
          ) : (
            <Link
              href={ROUTES.home}
              className="text-sm text-neutral-600 transition-colors hover:text-neutral-900"
            >
              ← Back to home
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
