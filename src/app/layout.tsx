import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { SITE, SITE_URL } from "@/lib/constants";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const TITLE = SITE.title;
const DESCRIPTION = SITE.description;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: SITE.name,
  keywords: [
    "responsive testing",
    "responsive design tester",
    "responsive design",
    "device preview",
    "iframe device preview",
    "viewport tester",
    "viewport testing",
    "mobile tablet desktop preview",
    "responsive website checker",
    "browser based responsive tool",
  ],
  authors: [{ name: SITE.name }],
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    siteName: SITE.name,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-white text-neutral-900 font-sans flex flex-col">
        {children}
      </body>
    </html>
  );
}
