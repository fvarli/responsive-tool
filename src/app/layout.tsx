import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const TITLE = "Responsive Tool | Responsive Website Testing";
const DESCRIPTION =
  "Preview and test websites across desktop, tablet, and mobile viewport sizes.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Responsive Tool",
  keywords: [
    "responsive testing",
    "responsive design",
    "device preview",
    "viewport testing",
    "responsive website checker",
  ],
  authors: [{ name: "Responsive Tool" }],
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    siteName: "Responsive Tool",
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
