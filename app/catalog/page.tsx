import { CatalogPage } from "@/components/catalog-page";
import { boards } from "@/lib/catalog";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Catalog", description: `Specs, pins and project ideas for ${boards.length} boards, sensors, modules and basic parts.` };

export default function Page() {
  return <CatalogPage />;
}
