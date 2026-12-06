import type { Metadata, Viewport } from "next";
import { Familjen_Grotesk } from "next/font/google";
import { ServiceWorker } from "@/ui/service-worker";
import "./globals.css";

// Ink traps are a printing device; Drawlith is named after drawing on stone.
const ui = Familjen_Grotesk({ variable: "--font-ui", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Drawlith", template: "%s · Drawlith" },
  description: "Your whiteboards, synced and offline-ready.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e3e6e1" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1e23" },
  ],
};

// Applies the saved theme before first paint so there is no flash.
// Also points Excalidraw at the self-hosted fonts in /public/fonts.
const themeScript = `window.EXCALIDRAW_ASSET_PATH=location.origin+"/";try{var t=localStorage.getItem("drawlith:theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} h-full antialiased`} suppressHydrationWarning>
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
