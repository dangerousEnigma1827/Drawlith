"use client";

import { useState, type ReactNode } from "react";
import { InlineRename } from "@/ui/inline-rename";
import { renameAsset } from "../assets";

/** Something you saved that is a control as a whole: while its name is written, the field stands in its place. */
export function Renameable({ id, name, label, children }: { id: string; name: string; label: string; children(rename: () => void): ReactNode }) {
  const [request, setRequest] = useState(0);
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className={editing ? "hidden" : "contents"}>{children(() => setRequest((n) => n + 1))}</div>
      <InlineRename
        value={name}
        label={label}
        request={request}
        onEditingChange={setEditing}
        onCommit={(next) => void renameAsset(id, next)}
        className="hidden"
        inputClassName="field h-9 w-full! min-w-0! max-w-full! rounded-[8px] px-2! text-[13px]!"
      />
    </>
  );
}
