import { SharedProject } from "@/components/loose-project";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Shared project", robots: { index: false } };

export default function Page() {
  return <SharedProject />;
}
