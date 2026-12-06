"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";

type Link = { id: string; role: "viewer" | "editor"; token: string; created_at: string };
type Member = { user_id: string; role: "viewer" | "editor"; display_name: string | null; joined_at: string };

const ROLE_LABEL = { viewer: "Can view", editor: "Can edit" } as const;
const ROLE_HINT = { viewer: "Opens read-only, with live cursors", editor: "Can draw and change everything" } as const;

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

  const url = (l: Link) => `${location.origin}/join#${l.token}`;
  const missing = (["editor", "viewer"] as const).filter((r) => !links.some((l) => l.role === r));
  return (
    <Dialog title="Share board" description="Anyone with a link can open this board without an account. Deleting a link removes everyone who joined through it." onClose={onClose}>
      <h3 className="mb-2 text-[13px] font-semibold">Links</h3>
      {links.length > 0 && (
        <ul className="mb-2 divide-y divide-rule border-y border-rule">
          {links.map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2.5">
              <Icon name={l.role === "editor" ? "pen" : "eye"} size={18} className="shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{ROLE_LABEL[l.role]}</p>
                <p className="truncate text-[13px] text-muted" title={url(l)}>
                  {url(l).replace(/^https?:\/\//, "")}
                </p>
              </div>
              <Button variant={copied === l.id ? "quiet" : "secondary"} icon={copied === l.id ? "check" : "link"} onClick={() => copy(l)}>
                {copied === l.id ? "Copied" : "Copy link"}
              </Button>
              <Button variant="danger" onClick={() => revoke(l.id)}>
                Delete link
              </Button>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {missing.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => create(r)}
              className="flex items-start gap-2.5 rounded-[4px] border border-dashed border-rule p-3 text-left hover:border-ink hover:border-solid"
            >
              <Icon name="plus" size={18} className="mt-px shrink-0" />
              <span>
                <span className="block text-[14px] font-semibold">Create {r === "editor" ? "edit" : "view"} link</span>
                <span className="block text-[13px] text-muted">{ROLE_HINT[r]}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {members.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 text-[13px] font-semibold">People with access</h3>
          <ul className="divide-y divide-rule border-y border-rule">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 py-2 text-[14px]">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-paper-3 text-[13px] font-semibold">
                  {(m.display_name || "G").slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate">{m.display_name || "Guest"}</span>
                <span className="text-[13px] text-muted">{ROLE_LABEL[m.role]}</span>
                <Button variant="danger" onClick={() => removeMember(m.user_id)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
