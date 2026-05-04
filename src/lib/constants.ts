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
