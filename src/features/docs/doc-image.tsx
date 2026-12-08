"use client";

import Image from "@tiptap/extension-image";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";
import { hashBlob, prepareImage } from "@/features/sync/files";
import { supabase } from "@/lib/supabase/client";

const BUCKET = "scenes";
const urls = new Map<string, Promise<string>>();

/** An object URL for a stored file, fetched with the reader's own access (the bucket is private). */
export function fileUrl(path: string) {
  let p = urls.get(path);
  if (!p) {
    p = supabase()
      .storage.from(BUCKET)
      .download(path)
      .then(({ data, error }) => {
        if (error || !data) throw error ?? new Error("missing");
        return URL.createObjectURL(data);
      });
    p.catch(() => urls.delete(path));
    urls.set(path, p);
  }
  return p;
}

/** Stores an image in the page's folder, named by its content, and returns its path. */
export async function uploadDocImage(pageId: string, file: File) {
  const blob = await prepareImage(file);
  const ext = (blob.type.split("/")[1] ?? "png").replace("svg+xml", "svg").replace("jpeg", "jpg");
  const path = `${pageId}/${await hashBlob(blob)}.${ext}`;
  const { error } = await supabase().storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  // Already there (same picture again) is fine.
  if (error && !/exists|duplicate/i.test(error.message)) throw error;
  return path;
}

function ImageView({ node, selected }: ReactNodeViewProps) {
  const path = node.attrs.path as string | null;
  const [state, setState] = useState<{ path: string; url: string | null }>({ path: "", url: null });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    fileUrl(path).then(
      (url) => alive && setState({ path, url }),
      () => alive && setState({ path, url: null }),
    );
    return () => {
      alive = false;
    };
  }, [path]);
  const src = path ? (state.path === path ? state.url : undefined) : (node.attrs.src as string);
  return (
    <NodeViewWrapper className={`doc-image ${selected ? "ProseMirror-selectednode" : ""}`} data-drag-handle="">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={(node.attrs.alt as string) ?? ""} draggable={false} />
      ) : (
        <div className="grid h-40 place-items-center rounded-[8px] bg-paper-2 text-[14px] text-muted">
          {src === null ? "This image couldn't be loaded." : "Loading image…"}
        </div>
      )}
    </NodeViewWrapper>
  );
}

/** Images kept in Drawlith's storage: the node holds the storage path, not a public URL. */
export const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      path: { default: null, parseHTML: (el) => el.getAttribute("data-path"), renderHTML: (a) => (a.path ? { "data-path": a.path } : {}) },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});
