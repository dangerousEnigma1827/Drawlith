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
  themeColor: "#1a1b20",
};

// Applies the theme before first paint so there is no flash: dark unless light was chosen.
// Also points Excalidraw at the self-hosted fonts in /public/fonts.
const themeScript = `window.EXCALIDRAW_ASSET_PATH=location.origin+"/";var t;try{t=localStorage.getItem("drawlith:theme")}catch(e){}if(t!=="light")document.documentElement.classList.add("dark")`;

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
