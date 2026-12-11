import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bohre Brothers EV — Agency",
    short_name: "Bohre EV",
    description: "Sales, billing, EMI and service for Bohre Brothers Electric Vehicles",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    background_color: "#f5f2ea",
    theme_color: "#0b4f3c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
