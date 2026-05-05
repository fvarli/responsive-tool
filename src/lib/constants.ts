export const SITE = {
  name: "Responsive Tool",
  title: "Responsive Tool | Responsive Website Testing",
  description:
    "Preview and test websites across desktop, tablet, and mobile viewport sizes.",
  tagline: "Responsive testing for modern websites.",
} as const;

export const ROUTES = {
  home: "/",
  app: "/app",
} as const;

export const HEADER_HEIGHT_PX = 64;

export const WORKSPACE_PADDING_PX = 48;

export const LOAD_TIMEOUT_MS = 10_000;

export const EXAMPLE_URL = "https://example.com";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://responsive-tool.local";

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2.0;
export const ZOOM_STEP = 0.1;
export const ZOOM_PRESETS: readonly number[] = [0.5, 0.75, 1.0, 1.5, 2.0];
