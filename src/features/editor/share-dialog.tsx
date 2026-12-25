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

/**
 * Links for the whole board, or, from one of its other pages, for that page alone: a page link
 * opens only that page, and access is enforced by the server either way.
 */
export function ShareDialog({ boardId, page, onClose }: { boardId: string; page: { id: string; title: string } | null; onClose(): void }) {
  const [scope, setScope] = useState<"board" | "page">("board");
  const sceneId = scope === "page" && page ? page.id : boardId;
  /** null until they have been read, so nobody makes a second link meanwhile. */
  const [links, setLinks] = useState<Link[] | null>(null);
  // Deleting a link shuts people out at once: the row asks first.
  const [deleting, setDeleting] = useState<string | null>(null);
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
      setLinks(l.error ? null : ((l.data as Link[]) ?? []));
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
    setDeleting(null);
    const { error } = await supabase().from("share_links").delete().eq("id", id);
    setError(error ? "The link couldn't be deleted, so it still works. Check your connection and try again." : null);
    await load();
  };
  const removeMember = async (userId: string) => {
    const { error } = await supabase().from("scene_members").delete().eq("scene_id", sceneId).eq("user_id", userId);
    setError(error ? "They couldn't be removed and still have access. Check your connection and try again." : null);
    await load();
  };
  const copy = async (link: Link) => {
    try {
      await navigator.clipboard.writeText(url(link));
    } catch {
      return setError("Your browser didn't allow copying. Select the address and copy it yourself.");
    }
    setCopied(link.id);
    setTimeout(() => setCopied(null), 1500);
  };

  const url = (l: Link) => `${location.origin}/join#${l.token}`;
  const missing = links ? (["editor", "viewer"] as const).filter((r) => !links.some((l) => l.role === r)) : [];
  return (
    <Dialog
      title={scope === "page" && page ? `Share “${page.title}”` : "Share board"}
      description={`Anyone with a link can open ${scope === "page" ? "this page, and nothing else on the board," : "this board and all its pages"} without an account. Deleting a link removes everyone who joined through it.`}
      onClose={onClose}
    >
      {page && (
        <div role="radiogroup" aria-label="What to share" className="mb-5 grid grid-cols-2 gap-1 rounded-[10px] bg-table p-1">
          {(["board", "page"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={scope === v}
              onClick={() => {
                if (v !== scope) setLinks(null);
                setScope(v);
                setDeleting(null);
                setError(null);
              }}
              className={`h-9 truncate rounded-[8px] px-3 text-[14px] ${scope === v ? "bg-paper font-semibold shadow-[0_0_0_1px_var(--rule)]" : "text-muted hover:text-ink"}`}
            >
              {v === "board" ? "Whole board" : `Only ${page.title}`}
            </button>
          ))}
        </div>
      )}
      <h3 className="mb-2 text-[13px] font-semibold">Links</h3>
      {!links && !error && <div aria-busy="true" aria-label="Loading links" className="h-[62px] animate-pulse rounded-[10px] bg-paper-2" />}
      {links && links.length > 0 && (
        <ul className="mb-2 divide-y divide-rule border-y border-rule">
          {links.map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2.5">
              <Icon name={l.role === "editor" ? "pen" : "eye"} size={18} className="shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{ROLE_LABEL[l.role]}</p>
                <p className="truncate text-[13px] text-muted select-all" title={url(l)}>
                  {url(l).replace(/^https?:\/\//, "")}
                </p>
              </div>
              {deleting === l.id ? (
                <>
                  <Button variant="quiet" autoFocus onClick={() => setDeleting(null)}>
                    Keep it
                  </Button>
                  <Button variant="danger-solid" onClick={() => revoke(l.id)}>
                    Remove access
                  </Button>
                </>
              ) : (
                <>
                  <Button variant={copied === l.id ? "quiet" : "secondary"} icon={copied === l.id ? "check" : "link"} onClick={() => copy(l)}>
                    {copied === l.id ? "Copied" : "Copy link"}
                  </Button>
                  <Button variant="danger" onClick={() => setDeleting(l.id)}>
                    Delete link
                  </Button>
                </>
              )}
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
              className="flex items-start gap-2.5 rounded-[10px] border border-dashed border-rule p-3 text-left hover:border-ink hover:border-solid"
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
