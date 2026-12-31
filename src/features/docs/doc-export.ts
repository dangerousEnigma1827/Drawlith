import katex from "katex";
import { fileUrl } from "./doc-image";
import { loadDrawing } from "./drawing-source";
import { drawingSvg } from "./drawing-svg";

const STYLE = `body{max-width:820px;margin:48px auto;padding:0 24px;font:16px/1.6 system-ui,sans-serif;color:#1b1d23}
img,svg{max-width:100%;height:auto}pre{background:#f2f3f5;padding:12px 16px;border-radius:8px;overflow-x:auto}
aside{background:#fff6d6;padding:4px 16px;border-radius:8px}blockquote{margin-left:0;padding-left:16px;border-left:3px solid #dfe1e6}
table{border-collapse:collapse}td,th{border:1px solid #dfe1e6;padding:6px 10px;text-align:left}
ul[data-type=taskList]{list-style:none;padding-left:0}ul[data-type=taskList] li{display:flex;gap:8px}ul[data-type=taskList] p{margin:0}`;

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/**
 * A document as one web page that needs nothing else: its pictures and drawings are inside it, its
 * equations are drawn by the browser. `missing` counts pictures that couldn't be fetched; a note stands there.
 */
export async function exportDocument(html: string, title: string): Promise<{ blob: Blob; missing: number }> {
  const page = new DOMParser().parseFromString(html, "text/html");
  let missing = 0;
  const put = async (el: Element, what: string, make: () => Promise<void>) => {
    try {
      await make();
    } catch {
      missing++;
      const note = page.createElement("p");
      note.textContent = `[${what} could not be included]`;
      el.replaceWith(note);
    }
  };
  await Promise.all([
    ...[...page.querySelectorAll("img[data-path]")].map((img) =>
      put(img, "A picture", async () => {
        const res = await fetch(await fileUrl(img.getAttribute("data-path")!));
        img.setAttribute("src", await dataUrl(await res.blob()));
      }),
    ),
    ...[...page.querySelectorAll("div[data-drawing]")].map((div) =>
      put(div, "A drawing", async () => {
        const drawing = await loadDrawing(div.getAttribute("data-page")!);
        if (drawing.kind !== "ready") throw new Error(drawing.kind);
        const svg = await drawingSvg(drawing, div.getAttribute("data-frame"));
        if (svg) div.replaceChildren(page.importNode(svg, true));
      }),
    ),
  ]);
  for (const el of page.querySelectorAll("[data-latex]"))
    el.innerHTML = katex.renderToString(el.getAttribute("data-latex")!, { output: "mathml", throwOnError: false, displayMode: el.tagName === "DIV" });
  page.head.innerHTML = `<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title></title><style>${STYLE}</style>`;
  page.title = title;
  const heading = page.createElement("h1");
  heading.textContent = title;
  page.body.prepend(heading);
  return { blob: new Blob([`<!doctype html>${page.documentElement.outerHTML}`], { type: "text/html" }), missing };
}
