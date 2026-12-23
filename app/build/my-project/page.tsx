import { MyProject } from "@/components/loose-project";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "My project", robots: { index: false } };

export default function Page() {
  return <MyProject />;
}
