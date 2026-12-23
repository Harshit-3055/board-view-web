import { boards } from "@/lib/catalog";
import { builtInProjects } from "@/lib/project";
import { siteUrl } from "@/lib/site";
import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/scan", "/build", "/catalog", "/about", ...boards.map(({ id }) => `/catalog/${id}`), ...builtInProjects.map(({ id }) => `/build/${id}`)];
  return paths.map((path) => ({ url: `${siteUrl}${path}` }));
}
