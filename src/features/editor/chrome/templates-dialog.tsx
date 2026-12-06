"use client";

import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { TEMPLATES, type Template } from "../templates";

/** Ready-made layouts for notes, planning and teaching. Everything inserted stays editable. */
export function TemplatesDialog({ onPick, onClose }: { onPick(t: Template): void; onClose(): void }) {
  return (
    <Dialog title="Start from a template" description="Placed in the middle of your view. Every part is ordinary shapes and text you can change." size="lg" onClose={onClose}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onPick(t)}
              className="flex w-full items-start gap-3 rounded-[10px] border border-rule p-3 text-left outline-none hover:border-ink/30 hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-cobalt"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-paper-3 text-ink">
                <Icon name={t.icon} />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{t.name}</span>
                <span className="mt-0.5 block text-[13px] leading-[18px] text-muted">{t.hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
