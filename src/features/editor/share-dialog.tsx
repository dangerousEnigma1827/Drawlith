"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";

type Link = { id: string; role: "viewer" | "editor"; token: string; created_at: string };
type Member = { user_id: string; role: "viewer" | "editor"; display_name: string | null; joined_at: string };

const ROLE_LABEL = { viewer: "Can view", editor: "Can edit" } as const;

export function ShareDialog({ sceneId, onClose }: { sceneId: string; onClose(): void }) {
  const [links, setLinks] = useState<Link[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);
  const load = async () => setVersion((v) => v + 1);

  useEffect(() => {
    const sb = supabase();
    let alive = true;
    void Promise.all([
      sb.from("share_links").select("id, role, token, created_at").eq("scene_id", sceneId).order("created_at"),
      sb.from("scene_members").select("user_id, role, display_name, joined_at").eq("scene_id", sceneId).order("joined_at"),
    ]).then(([l, m]) => {
      if (!alive) return;
      if (l.error || m.error) setError("Sharing needs a connection. Try again when you're online.");
      setLinks((l.data as Link[]) ?? []);
      setMembers((m.data as Member[]) ?? []);
    });
    return () => {
      alive = false;
    };
  }, [sceneId, version]);

  const create = async (role: Link["role"]) => {
    // Make sure the board exists on the server before it can be shared.
    const { error } = await supabase().from("share_links").insert({ scene_id: sceneId, role });
    if (error) setError("Couldn't create the link. Wait until the board shows Saved, then try again.");
    await load();
  };
  const revoke = async (id: string) => {
    await supabase().from("share_links").delete().eq("id", id);
    await load();
  };
  const removeMember = async (userId: string) => {
    await supabase().from("scene_members").delete().eq("scene_id", sceneId).eq("user_id", userId);
    await load();
  };
  const copy = async (link: Link) => {
    await navigator.clipboard.writeText(`${location.origin}/join#${link.token}`);
    setCopied(link.id);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <Dialog title="Share board" onClose={onClose}>
      <p className="mb-4 text-sm text-pencil">
        Anyone with a link can open this board without an account. Deleting a link removes everyone who joined through it.
      </p>
      <ul className="mb-3 space-y-2">
        {links.map((l) => (
          <li key={l.id} className="flex items-center gap-2 rounded-lg border border-rule px-3 py-2">
            <span className="flex-1 text-sm font-medium">{ROLE_LABEL[l.role]}</span>
            <Button onClick={() => copy(l)}>{copied === l.id ? "Copied" : "Copy link"}</Button>
            <Button variant="danger" onClick={() => revoke(l.id)}>
              Delete link
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {!links.some((l) => l.role === "viewer") && <Button onClick={() => create("viewer")}>Create view link</Button>}
        {!links.some((l) => l.role === "editor") && <Button onClick={() => create("editor")}>Create edit link</Button>}
      </div>
      {members.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 text-sm font-semibold">People with access</h3>
          <ul className="space-y-1">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-2 text-sm">
                <span className="flex-1">{m.display_name || "Guest"}</span>
                <span className="text-pencil">{ROLE_LABEL[m.role]}</span>
                <Button variant="danger" onClick={() => removeMember(m.user_id)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
