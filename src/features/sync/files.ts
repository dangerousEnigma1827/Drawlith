"use client";

import type { BinaryFileData, BinaryFiles } from "@excalidraw/excalidraw/types";
import { localDb, localUser, type LocalFile } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";

/** Longest side we keep. Excalidraw itself would cut images down to 1440px. */
const MAX_IMAGE_SIDE = 4096;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const BUCKET = "scenes";

export async function hashBlob(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataURLToBlob(dataURL: string): Promise<Blob> {
  return (await fetch(dataURL)).blob();
}

/** Downscale raster images whose longest side exceeds MAX_IMAGE_SIDE; keep everything else untouched. */
export async function prepareImage(file: Blob): Promise<Blob> {
  if (file.type === "image/svg+xml" || file.type === "image/gif") return checkSize(file);
  const bitmap = await createImageBitmap(file);
  const scale = MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height);
  if (scale >= 1) {
    bitmap.close();
    return checkSize(file);
  }
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = file.type === "image/jpeg" ? "image/jpeg" : file.type === "image/png" ? "image/png" : "image/webp";
  return checkSize(await canvas.convertToBlob({ type, quality: 0.92 }));
}

function checkSize(blob: Blob) {
  if (blob.size > MAX_IMAGE_BYTES) throw new Error(`Image is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB`);
  return blob;
}

/** Keeps a scene's images in IndexedDB and in storage at "<sceneId>/<fileId>". */
export class SceneFiles {
  private seen = new Set<string>();
  private uploading: Promise<void> | null = null;

  constructor(
    private readonly sceneId: string,
    private readonly canUpload: boolean,
    /** Whose device copy these go in, whoever signs in meanwhile. */
    private readonly userId = localUser(),
  ) {}

  /** Called with Excalidraw's files on every change; persists new ones locally right away. */
  async remember(files: BinaryFiles) {
    const fresh = Object.values(files).filter((f) => !this.seen.has(f.id) && f.dataURL);
    if (!fresh.length) return;
    const db = await localDb(this.userId);
    for (const f of fresh) {
      this.seen.add(f.id);
      const existing = await db.get("files", f.id);
      const record: LocalFile = existing ?? {
        fileId: f.id,
        mimeType: f.mimeType,
        dataURL: f.dataURL,
        created: f.created ?? Date.now(),
        uploadedTo: [],
        pendingFor: [],
      };
      if (this.canUpload && !record.uploadedTo.includes(this.sceneId) && !record.pendingFor.includes(this.sceneId)) {
        record.pendingFor.push(this.sceneId);
      }
      await db.put("files", record);
    }
  }

  /** Upload every file this scene still needs. Safe to call repeatedly. */
  upload(): Promise<void> {
    if (!this.canUpload) return Promise.resolve();
    this.uploading ??= this.doUpload().finally(() => (this.uploading = null));
    return this.uploading;
  }

  private async doUpload() {
    const db = await localDb(this.userId);
    const all = await db.getAll("files");
    for (const file of all.filter((f) => f.pendingFor.includes(this.sceneId))) {
      const blob = await dataURLToBlob(file.dataURL);
      const { error } = await supabase()
        .storage.from(BUCKET)
        .upload(`${this.sceneId}/${file.fileId}`, blob, { contentType: file.mimeType, upsert: false });
      // Content-addressed: "already exists" means it is already there.
      if (error && !/exists|duplicate/i.test(error.message)) throw error;
      const latest = (await db.get("files", file.fileId)) ?? file;
      latest.pendingFor = latest.pendingFor.filter((s) => s !== this.sceneId);
      if (!latest.uploadedTo.includes(this.sceneId)) latest.uploadedTo.push(this.sceneId);
      await db.put("files", latest);
    }
  }

  /** Resolve files from IndexedDB, then storage (unless only this device is asked). Missing ones are skipped (retry later). */
  async load(fileIds: string[], { deviceOnly = false } = {}): Promise<BinaryFileData[]> {
    const db = await localDb(this.userId);
    const out: BinaryFileData[] = [];
    const add = (record: LocalFile) => {
      this.seen.add(record.fileId);
      out.push({
        id: record.fileId as BinaryFileData["id"],
        mimeType: record.mimeType as BinaryFileData["mimeType"],
        dataURL: record.dataURL as BinaryFileData["dataURL"],
        created: record.created,
      });
    };
    const ids = [...new Set(fileIds)];
    const here = await Promise.all(ids.map((id) => db.get("files", id)));
    here.forEach((record) => record && add(record));
    if (deviceOnly) return out;
    const missing = ids.filter((_, i) => !here[i]);
    const fetchNext = async (): Promise<void> => {
      const id = missing.shift();
      if (!id) return;
      const { data, error } = await supabase().storage.from(BUCKET).download(`${this.sceneId}/${id}`);
      if (!error && data) {
        const record: LocalFile = { fileId: id, mimeType: data.type || "image/png", dataURL: await blobToDataURL(data), created: Date.now(), uploadedTo: [this.sceneId], pendingFor: [] };
        await db.put("files", record);
        add(record);
      }
      return fetchNext();
    };
    // A few at a time: a board full of pictures shouldn't hold up everything else.
    await Promise.all([1, 2, 3, 4].map(fetchNext));
    return out;
  }
}
