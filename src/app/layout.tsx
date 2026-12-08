import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Mona_Sans } from "next/font/google";
import { ServiceWorker } from "@/ui/service-worker";
import "./globals.css";

// One family, Mona Sans (OFL). Hierarchy comes from weight and the width axis: headings are set
// wide, the interface at normal width, the wordmark condensed.
const ui = Mona_Sans({ variable: "--font-ui", subsets: ["latin"], axes: ["wdth"] });
// Code gets its own face (OFL): clear 0/O and 1/l/I, made for reading code.
const code = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Drawlith", template: "%s · Drawlith" },
  description: "Your whiteboards, synced and offline-ready.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1b20" },
  ],
};

// Applies the saved theme before first paint so there is no flash.
// Also points Excalidraw at the self-hosted fonts in /public/fonts.
const themeScript = `window.EXCALIDRAW_ASSET_PATH=location.origin+"/";try{var t=localStorage.getItem("drawlith:theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${code.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
