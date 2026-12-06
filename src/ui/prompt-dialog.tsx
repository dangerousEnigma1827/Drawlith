"use client";

import { useState } from "react";
import { Button, Field } from "./button";
import { Dialog } from "./dialog";

/** A one-field dialog for names. */
export function PromptDialog({
  title,
  label,
  initial = "",
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  initial?: string;
  submitLabel: string;
  onSubmit(value: string): Promise<void> | void;
  onClose(): void;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={title} size="sm" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSubmit(value.trim());
            onClose();
          } catch (err) {
            setError((err as Error).message || "That didn't work. Check your connection and try again.");
            setBusy(false);
          }
        }}
      >
        <label className="block space-y-1.5">
          <span className="block text-[13px] font-medium">{label}</span>
          <Field autoFocus value={value} maxLength={200} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
        </label>
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !value.trim()}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
