import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/components/App";
import { Shell } from "@/components/Shell";
import { Inter, Space_Grotesk } from "next/font/google";

// Fonts are served by the site itself (no request to Google when a page opens) and are not
// preloaded, so on a slow connection the page and its code come first; text shows at once
// in the system font and switches when the font arrives.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", preload: false, variable: "--ff-inter" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], display: "swap", preload: false, variable: "--ff-grotesk" });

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
    <html lang="fr" className={`${inter.variable} ${grotesk.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LITE }} />
      </head>
      <body>
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
      </body>
    </html>
  );
}
