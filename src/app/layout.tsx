import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import { ServiceWorker } from "@/ui/service-worker";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ variable: "--font-schibsted", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Drawlith", template: "%s · Drawlith" },
  description: "Your whiteboards, synced and offline-ready.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9eceb" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1f22" },
  ],
};

// Applies the saved theme before first paint so there is no flash.
// Also points Excalidraw at the self-hosted fonts in /public/fonts.
const themeScript = `window.EXCALIDRAW_ASSET_PATH=location.origin+"/";try{var t=localStorage.getItem("drawlith:theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${schibsted.variable} h-full antialiased`} suppressHydrationWarning>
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
