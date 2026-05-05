export type RecentUrl = {
  url: string;
  lastUsedAt: number; // epoch ms
};

type StorageState = {
  version: 1;
  entries: RecentUrl[];
};

const STORAGE_KEY = "responsive-tool:recent-urls:v1";
const MAX_ENTRIES = 20;

function safeRead(): StorageState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as { version?: unknown }).version !== 1 ||
      !Array.isArray((parsed as { entries?: unknown }).entries)
    ) {
      return null;
    }
    const rawEntries = (parsed as { entries: unknown[] }).entries;
    const entries: RecentUrl[] = [];
    for (const e of rawEntries) {
      if (
        typeof e === "object" &&
        e !== null &&
        typeof (e as RecentUrl).url === "string" &&
        typeof (e as RecentUrl).lastUsedAt === "number"
      ) {
        entries.push({
          url: (e as RecentUrl).url,
          lastUsedAt: (e as RecentUrl).lastUsedAt,
        });
      }
    }
    return { version: 1, entries: entries.slice(0, MAX_ENTRIES) };
  } catch {
    return null;
  }
}

function safeWrite(state: StorageState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded or storage disabled — silent fallback.
  }
}

export function loadRecentUrls(): RecentUrl[] {
  return safeRead()?.entries ?? [];
}

export function recordRecentUrl(url: string): void {
  const current = safeRead()?.entries ?? [];
  const filtered = current.filter((e) => e.url !== url);
  const next: RecentUrl[] = [
    { url, lastUsedAt: Date.now() },
    ...filtered,
  ].slice(0, MAX_ENTRIES);
  safeWrite({ version: 1, entries: next });
}

export function clearRecentUrls(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Silent.
  }
}

export function formatRelativeTime(epochMs: number, now = Date.now()): string {
  const diffMs = Math.max(0, now - epochMs);
  const sec = Math.floor(diffMs / 1000);
  if (sec < 45) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  return `${day} day${day === 1 ? "" : "s"} ago`;
}
