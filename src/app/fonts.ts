import { JetBrains_Mono, Mona_Sans } from "next/font/google";

// One family, Mona Sans (OFL). Hierarchy comes from weight and the width axis: headings are set
// wide, the interface at normal width, the wordmark condensed.
const ui = Mona_Sans({ variable: "--font-ui", subsets: ["latin"], axes: ["wdth"] });
// Code gets its own face (OFL): clear 0/O and 1/l/I, made for reading code.
const code = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"] });

export const htmlClass = `${ui.variable} ${code.variable} h-full antialiased`;
