import { Empty, LinkButton } from "@/components/ui";
import { WifiOff } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "No connection", robots: { index: false } };

export default function Page() {
  return <Empty icon={<WifiOff size={34} />} title="No connection" action={<LinkButton href="/build" look="primary">Open Build</LinkButton>}>This page hasn&apos;t been opened on this device before. Pages you&apos;ve seen still work.</Empty>;
}
