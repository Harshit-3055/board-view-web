import { SavedPage } from "@/components/catalog-page";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Saved", robots: { index: false } };

export default function Page() {
  return <SavedPage />;
}
