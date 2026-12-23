import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Board View", short_name: "Board View", description: "Identify electronics parts and build with them.", start_url: "/scan", id: "/", display: "standalone", orientation: "any",
    background_color: "#0b0d0f", theme_color: "#0b0d0f", categories: ["education", "utilities"],
    icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
    shortcuts: [{ name: "Scan a part", url: "/scan" }, { name: "Build something", url: "/build" }],
  };
}
