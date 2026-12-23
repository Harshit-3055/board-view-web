"use client";

import { cx } from "@/lib/cx";
import { useSavedData, useStore } from "@/lib/store";
import { Bookmark, Hammer, LayoutGrid, ScanLine } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Mark } from "./art";

const tabs = [
  { href: "/scan", name: "Scan", icon: ScanLine },
  { href: "/build", name: "Build", icon: Hammer },
  { href: "/catalog", name: "Catalog", icon: LayoutGrid },
  { href: "/saved", name: "Saved", icon: Bookmark },
];

export function Header() {
  const path = usePathname();
  const parts = useStore((state) => Object.keys(state.kit).length);
  useSavedData();
  useEffect(() => {
    // Keep the pages and the scanner on this device, so the site also works without a connection.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const isReturning = navigator.serviceWorker.controller !== null;
    void navigator.serviceWorker.register("/sw.js").then(() => {
      const isSaving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
      // People who come back get every part and project, once the page has settled.
      if (isReturning && !isSaving) setTimeout(() => navigator.serviceWorker.controller?.postMessage("keep everything"), 5000);
    }).catch(() => {});
  }, []);
  return (
    <header className="no-print sticky top-0 z-30 border-b border-edge bg-night/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5">
        <Link href="/" className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight"><Mark className="size-8 text-mint" />Board View</Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {tabs.map(({ href, name }) => {
            const active = path.startsWith(href);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cx("rounded-full px-4 py-2 text-[0.95rem] font-semibold transition", active ? "bg-white/10 text-white" : "text-muted hover:text-white")}>{name}</Link>;
          })}
        </nav>
        <Link href="/build#parts" className="ml-auto text-sm font-semibold text-muted transition hover:text-white">My Parts{parts > 0 && <span className="ml-2 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-ink tabular-nums">{parts}</span>}</Link>
      </div>
    </header>
  );
}

/** The same four tabs as the iPhone app, within reach of a thumb. */
export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-night/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <div className="mx-auto flex max-w-lg">
        {tabs.map(({ href, name, icon: Icon }) => {
          const active = path.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cx("flex flex-1 flex-col items-center gap-1 pt-2.5 pb-2 text-xs font-semibold", active ? "text-mint" : "text-muted")}>
              <Icon size={22} strokeWidth={active ? 2.4 : 2} />{name}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="no-print mt-20 border-t border-edge">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 text-sm text-muted sm:grid-cols-[1.4fr_1fr]">
        <div className="max-w-md space-y-2">
          <p className="flex items-center gap-2 font-display text-base font-bold text-white"><Mark className="size-6 text-mint" />Board View</p>
          <p>A college project for finding out what an electronics part is and what to build with it. Check every pin against the print on your own part before you connect power.</p>
        </div>
        <ul className="space-y-1.5 sm:justify-self-end">
          <li><Link href="/about" className="hover:text-white">Privacy and credits</Link></li>
          <li><Link href="/scan" className="hover:text-white">Scan a part</Link></li>
          <li><Link href="/catalog" className="hover:text-white">All parts</Link></li>
        </ul>
      </div>
    </footer>
  );
}
