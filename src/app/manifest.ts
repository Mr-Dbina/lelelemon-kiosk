import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lelelemon Kiosk",
    short_name: "Lelelemon",
    start_url: "/kiosk",
    scope: "/",
    display: "standalone",
    // Manifest needs literal colors: --page and --brand.
    background_color: "#f7f7f5",
    theme_color: "#fedf05",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
