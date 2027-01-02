import type { Metadata, Viewport } from "next";
import { Look } from "@/ui/look";
import { NoSavePage } from "@/ui/no-save-page";
import { ServiceWorker } from "@/ui/service-worker";
import { Tips } from "@/ui/tips";
import { htmlClass } from "./fonts";
import "./globals.css";
import { startLook } from "./start-look";

export const metadata: Metadata = {
  title: { default: "Drawlith", template: "%s · Drawlith" },
  description: "A whiteboard with documents built in. It opens instantly, works offline, and syncs live with anyone you invite.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#1a1b20",
};

// Applies the theme before first paint so there is no flash: dark unless light (or a light system) was chosen.
// Marks a browser that holds an account session, so "/" opens on your boards, not the landing page.
// Notes whether the pointer or the keyboard was used last: only the keyboard gets focus rings (globals.css).
// Also points Excalidraw at the self-hosted fonts in /public/fonts.
const firstScript = `window.EXCALIDRAW_ASSET_PATH=location.origin+"/";(${startLook})();var d=document.documentElement;addEventListener("pointerdown",function(){d.dataset.pointer=""},true);addEventListener("keydown",function(e){if(e.key.length>1&&!/^(Shift|Control|Alt|Meta)$/.test(e.key))delete d.dataset.pointer},true)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={htmlClass} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: firstScript }} />
      </head>
      <body className="min-h-full">
        {children}
        <ServiceWorker />
        <NoSavePage />
        <Tips />
        <Look />
      </body>
    </html>
  );
}
