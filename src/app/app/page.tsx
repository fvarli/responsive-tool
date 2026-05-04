import type { Metadata } from "next";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ToolShell } from "@/components/tool/ToolShell";

export const metadata: Metadata = {
  title: "App | Responsive Tool",
  description:
    "Multi-device responsive preview workspace. Paste a public URL to preview it across mobile, tablet, and desktop sizes.",
};

export default function AppPage() {
  return (
    <>
      <SiteHeader variant="tool" />
      <ToolShell />
    </>
  );
}
