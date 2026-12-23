import { PlanReady } from "@/components/ai";
import { Footer, Header, TabBar } from "@/components/shell";
import { siteUrl } from "@/lib/site";
import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Mono, Red_Hat_Text } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const display = Red_Hat_Display({ subsets: ["latin"], variable: "--font-display-face" });
const text = Red_Hat_Text({ subsets: ["latin"], variable: "--font-text" });
const mono = Red_Hat_Mono({ subsets: ["latin"], variable: "--font-code" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Board View: identify electronics parts and build with them", template: "%s · Board View" },
  description: "Point a camera at a board, sensor or module to find out what it is, see its pins and get projects you can build with the parts you own.",
  applicationName: "Board View",
  appleWebApp: { capable: true, title: "Board View", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#0b0d0f", colorScheme: "dark", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mono.variable}`}>
      <body className="flex flex-col pb-[calc(4.2rem+env(safe-area-inset-bottom))] antialiased md:pb-0 print:pb-0">
        <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-mint focus:px-4 focus:py-2 focus:text-ink">Skip to content</a>
        <Header />
        <main id="content" className="flex-1">{children}</main>
        <Footer />
        <PlanReady />
        <TabBar />
      </body>
    </html>
  );
}
