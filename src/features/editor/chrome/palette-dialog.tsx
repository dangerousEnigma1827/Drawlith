"use client";

import { useState } from "react";
import { Button, IconButton } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { putAsset, removeAsset, useAssets } from "../assets";
import { DEFAULT_PALETTE, PALETTES, readPalette, useBoardPalette, type Palette } from "../palette";
import { Well } from "./effect-controls";
import { Renameable } from "./renameable";
import { UndoNotice } from "./undo-notice";

const HUES = ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Violet", "Pink", "Brown"];

/** The board's palette: choosing one recolours what was drawn with the last. */
export function PaletteDialog({ onPick, onClose }: { onPick(p: Palette): void; onClose(): void }) {
  const current = useBoardPalette() ?? DEFAULT_PALETTE;
  const mine = useAssets("palette").flatMap((a) => {
    const p = readPalette(a.data);
    return p ? [{ id: a.id, name: a.name, colors: p.colors }] : [];
  });
  const [making, setMaking] = useState<Palette | null>(null);
  const isOn = (p: Palette) => p.colors.join() === current.colors.join();
  const pick = (p: Palette) => (
      <button
        type="button"
        aria-pressed={isOn(p)}
        onClick={() => onPick({ name: p.name, colors: p.colors })}
        className={`flex h-12 min-w-0 flex-1 items-center gap-3 rounded-[10px] px-3 text-left outline-none focus-visible:outline-2 focus-visible:outline-cobalt ${isOn(p) ? "shadow-[0_0_0_1.5px_var(--cobalt)]" : "hover:bg-paper-2"}`}
      >
        <span className="w-24 truncate text-[14px] font-medium">{p.name}</span>
        <span aria-hidden="true" className="flex flex-1 overflow-hidden rounded-[6px]">
          {p.colors.map((c, i) => (
            <span key={i} className="h-6 flex-1" style={{ background: c }} />
          ))}
        </span>
        <Icon name="check" size={18} className={isOn(p) ? "text-cobalt" : "invisible"} />
      </button>
  );
  const row = (p: Palette, id?: string) => (
    <li key={id ?? p.name} className="flex items-center gap-1">
      {id ? (
        <Renameable id={id} name={p.name} label="Palette name">
          {(rename) => (
            <>
              {pick(p)}
              <IconButton icon="pen" size={32} label={`Rename the palette ${p.name}`} tooltip="top" onPress={rename} />
              <IconButton icon="trash" size={32} label={`Remove the palette ${p.name}`} tooltip="top" onPress={() => void removeAsset(id)} />
            </>
          )}
        </Renameable>
      ) : (
        pick(p)
      )}
    </li>
  );
  return (
    <Dialog title="Board colours" description="Everything drawn with the board's colours changes with them. Colours you mixed yourself, and sticky notes, stay." onClose={onClose}>
      <ul className="-mx-3 space-y-1 pt-0.5">
        {PALETTES.map((p) => row(p))}
        {mine.map((p) => row(p, p.id))}
      </ul>
      {making ? (
        <form
          className="mt-5 space-y-4 border-t border-rule pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            const made = { ...making, name: making.name.trim() || "My palette" };
            void putAsset({ kind: "palette", name: made.name, data: made });
            onPick(made);
            setMaking(null);
          }}
        >
          <div className="grid grid-cols-9 justify-items-center gap-1">
            {making.colors.map((c, i) => (
              <span key={i} className="grid justify-items-center gap-1.5">
                <Well label={HUES[i]} value={c} onChange={(v) => setMaking({ ...making, colors: making.colors.map((was, at) => (at === i ? v.toLowerCase() : was)) })} />
                <span aria-hidden="true" className="text-[13px] tracking-[-0.02em] text-muted">
                  {HUES[i]}
                </span>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input aria-label="Palette name" value={making.name} maxLength={60} placeholder="My palette" onChange={(e) => setMaking({ ...making, name: e.target.value })} className="field h-9 min-w-0 flex-1 rounded-[8px] px-3 text-[14px]" />
            <Button variant="quiet" size="sm" onClick={() => setMaking(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Save and use
            </Button>
          </div>
        </form>
      ) : (
        <Button className="mt-4" variant="quiet" size="sm" icon="plus" onClick={() => setMaking({ name: "", colors: current.colors })}>
          Make your own
        </Button>
      )}
      <UndoNotice />
    </Dialog>
  );
}
