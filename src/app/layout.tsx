import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Mona_Sans } from "next/font/google";
import { NoSavePage } from "@/ui/no-save-page";
import { ServiceWorker } from "@/ui/service-worker";
import { Tips } from "@/ui/tips";
import "./globals.css";

// One family, Mona Sans (OFL). Hierarchy comes from weight and the width axis: headings are set
// wide, the interface at normal width, the wordmark condensed.
const ui = Mona_Sans({ variable: "--font-ui", subsets: ["latin"], axes: ["wdth"] });
// Code gets its own face (OFL): clear 0/O and 1/l/I, made for reading code.
const code = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"] });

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
const themeScript = `window.EXCALIDRAW_ASSET_PATH=location.origin+"/";var d=document.documentElement,t;try{t=localStorage.getItem("drawlith:theme");for(var k in localStorage)if(/^sb-.+-auth-token$/.test(k)){var s=JSON.parse(localStorage.getItem(k));if(s&&s.user&&!s.user.is_anonymous)d.dataset.account=""}if(/"reducedMotion":true/.test(localStorage.getItem("drawlith:prefs")||""))d.classList.add("reduce-motion")}catch(e){}if(t==="system"?matchMedia("(prefers-color-scheme: dark)").matches:t!=="light")d.classList.add("dark");addEventListener("pointerdown",function(){d.dataset.pointer=""},true);addEventListener("keydown",function(e){if(e.key.length>1&&!/^(Shift|Control|Alt|Meta)$/.test(e.key))delete d.dataset.pointer},true)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${code.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        {children}
        <ServiceWorker />
        <NoSavePage />
        <Tips />
      </body>
    </html>
  );
}
