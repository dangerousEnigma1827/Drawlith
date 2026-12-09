// Deletes the throwaway @test.local users an e2e run against a hosted project created, their
// storage files first (rows go by cascade). Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from "@supabase/supabase-js";

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data, error } = await sb.auth.admin.listUsers({ perPage: 1000 });
if (error) throw error;
// Guests the run made: anonymous users created after --since=<ISO time>, so real guests are kept.
const since = process.argv.find((a) => a.startsWith("--since="))?.slice(8);
const users = data.users.filter((u) => u.email?.endsWith("@test.local") || (since && u.is_anonymous && u.created_at >= since));
for (const u of users) {
  const { data: scenes } = await sb.from("scenes").select("id").eq("owner_id", u.id);
  for (const { id } of scenes ?? []) {
    const { data: files } = await sb.storage.from("scenes").list(id, { limit: 1000 });
    if (files?.length) await sb.storage.from("scenes").remove(files.map((f) => `${id}/${f.name}`));
  }
  const { error: delErr } = await sb.auth.admin.deleteUser(u.id);
  if (delErr) throw delErr;
}
console.log(`deleted ${users.length} test users`);
