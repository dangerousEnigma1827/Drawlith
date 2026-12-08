"use client";

import { getHTMLFromFragment, getSchema, type Editor } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import { fromBase64 } from "lib0/buffer";
import * as Y from "yjs";
import { supabase } from "@/lib/supabase/client";
import { contentExtensions } from "./schema";

/** The document as it was in a version, as ProseMirror JSON. */
async function versionJSON(snapshotId: string) {
  const { data, error } = await supabase().from("scene_snapshots").select("doc_updates").eq("id", snapshotId).single();
  if (error) throw error;
  const doc = new Y.Doc();
  for (const u of (data.doc_updates as string[] | null) ?? []) Y.applyUpdate(doc, fromBase64(u));
  return yDocToProsemirrorJSON(doc, "default");
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A small, self-contained page showing an old version (shown in a sandboxed frame). */
export async function previewVersion(snapshotId: string) {
  const schema = getSchema(contentExtensions());
  const json = await versionJSON(snapshotId);
  const body = json.content?.length ? getHTMLFromFragment(Node.fromJSON(schema, json).content, schema) : `<p class="empty">${escape("This version is empty.")}</p>`;
  return `<!doctype html><meta charset="utf-8"><style>
    body{font:16px/1.6 system-ui,sans-serif;color:#1b1d23;margin:24px 28px;max-width:640px}
    h1,h2,h3{line-height:1.2;letter-spacing:-.01em} img{max-width:100%} pre{background:#17191e;color:#e6e8ee;padding:12px;border-radius:8px;overflow:auto}
    aside{background:#fff3bf;border-left:4px solid #fcc419;padding:8px 12px;border-radius:4px} blockquote{border-left:3px solid #1b1d23;margin:0;padding-left:12px}
    table{border-collapse:collapse} td,th{border:1px solid #d5d8de;padding:4px 8px} .empty{color:#6b7180}
  </style>${body}`;
}

/** Writes an old version back as a new edit, so every collaborator converges on it. */
export async function restoreVersion(snapshotId: string, editor: Editor) {
  const json = await versionJSON(snapshotId);
  editor.commands.setContent(json.content?.length ? json : { type: "doc", content: [{ type: "paragraph" }] });
}
