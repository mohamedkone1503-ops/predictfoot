import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/components/App";
import { Shell } from "@/components/Shell";

export const metadata: Metadata = {
  title: "PredictFoot",
  description: "Analyse IA de matchs de football : probabilités, scores probables, projections de compétitions.",
  appleWebApp: { capable: true, title: "PredictFoot", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

// Light mode (less data, no animations): on when the user chose it, or when the phone asks to save data.
const LITE = `try{var l=localStorage.getItem("pf_lite"),c=navigator.connection;if(l==="1"||(l===null&&c&&c.saveData))document.documentElement.classList.add("lite")}catch(e){}`;
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#060b18" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LITE }} />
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
