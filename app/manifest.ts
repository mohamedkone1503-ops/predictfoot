import type { MetadataRoute } from "next";

// Makes PredictFoot installable on a phone's home screen.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PredictFoot",
    short_name: "PredictFoot",
    description: "Analyse IA de matchs de football : probabilités, combinés, carnet de paris.",
    start_url: "/app",
    display: "standalone",
    background_color: "#060b18",
    theme_color: "#060b18",
    lang: "fr",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
