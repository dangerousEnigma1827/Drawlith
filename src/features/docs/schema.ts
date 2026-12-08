"use client";

import type { Extensions } from "@tiptap/core";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import Highlight from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Mathematics, { type MathematicsOptions } from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { DocImage } from "./doc-image";
import { Drawing, type DrawingOptions } from "./drawing";
import { Callout } from "./extensions";

const lowlight = createLowlight(common);

/**
 * Everything a document can contain. The editor adds behaviour (collaboration, menus, find) on
 * top; version previews and exports use exactly this, so they read the same content.
 */
export function contentExtensions(
  math: Pick<MathematicsOptions, "blockOptions" | "inlineOptions"> = {},
  drawing: Partial<DrawingOptions> = {},
): Extensions {
  return [
    StarterKit.configure({
      undoRedo: false, // Yjs keeps the undo history, per person.
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: "https", HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Details.configure({ persist: true }),
    DetailsSummary,
    DetailsContent,
    TableKit.configure({ table: { resizable: true } }),
    DocImage,
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    Mathematics.configure({ katexOptions: { throwOnError: false }, ...math }),
    CodeBlockLowlight.configure({ lowlight, defaultLanguage: null }),
    Callout,
    Drawing.configure(drawing),
  ];
}
