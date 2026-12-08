import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const RETENTION_DAYS = 30;
const BUCKET = "scenes";

/**
 * Daily (Vercel Cron): permanently deletes boards and folders that have been in the trash
 * for more than 30 days, storage files first so nothing is orphaned.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response("Supabase is not configured", { status: 500 });

  const sb = createClient<Database>(url, key, { auth: { persistSession: false } });
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86400_000).toISOString();

  const { data: folders, error: fErr } = await sb.from("folders").select("id").lt("deleted_at", cutoff);
  if (fErr) return new Response(fErr.message, { status: 500 });
  const folderIds = (folders ?? []).map((f) => f.id);

  // Expired boards, plus every board inside an expired folder (deleted by cascade).
  const expired = await sb.from("scenes").select("id").lt("deleted_at", cutoff);
  const inFolders = folderIds.length ? await sb.from("scenes").select("id").in("folder_id", folderIds) : { data: [], error: null };
  if (expired.error || inFolders.error) return new Response("Query failed", { status: 500 });
  const boards = [...new Set([...(expired.data ?? []), ...(inFolders.data ?? [])].map((s) => s.id))];
  // Pages go with their board (by cascade), so their files go too.
  const pages = boards.length ? await sb.from("scenes").select("id").in("board_id", boards) : { data: [], error: null };
  if (pages.error) return new Response("Query failed", { status: 500 });
  const sceneIds = [...new Set([...boards, ...(pages.data ?? []).map((p) => p.id)])];

  for (const id of sceneIds) {
    const { data: files, error } = await sb.storage.from(BUCKET).list(id, { limit: 1000 });
    if (error) return new Response(`Storage list failed for ${id}`, { status: 500 });
    if (files?.length) {
      const { error: rmErr } = await sb.storage.from(BUCKET).remove(files.map((f) => `${id}/${f.name}`));
      if (rmErr) return new Response(`Storage delete failed for ${id}`, { status: 500 });
    }
  }
  if (expired.data?.length) await sb.from("scenes").delete().in("id", expired.data.map((s) => s.id));
  if (folderIds.length) await sb.from("folders").delete().in("id", folderIds);

  return Response.json({ deletedScenes: sceneIds.length, deletedFolders: folderIds.length });
}
