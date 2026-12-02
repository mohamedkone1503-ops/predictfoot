import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/components/App";
import { Shell } from "@/components/Shell";

export const metadata: Metadata = {
  title: "PredictFoot",
  description: "Analyse IA de matchs de football : probabilités, scores probables, projections de compétitions.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#060b18" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" />
      </head>
      <body>
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
      </body>
    </html>
  );
}
