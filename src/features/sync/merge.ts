/** The fields of an Excalidraw element the sync layer cares about. Everything else is opaque. */
export interface SyncElement {
  id: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  index?: string | null;
  [key: string]: unknown;
}

/**
 * Same rule as Excalidraw's reconcileElements and the server's push_elements:
 * higher version wins, equal versions are broken by the lower versionNonce.
 */
export function wins(candidate: SyncElement, current: SyncElement | undefined): boolean {
  if (!current) return true;
  if (candidate.version !== current.version) return candidate.version > current.version;
  return candidate.versionNonce < current.versionNonce;
}

export function sameRevision(a: SyncElement, b: { version: number; versionNonce: number } | undefined) {
  return !!b && a.version === b.version && a.versionNonce === b.versionNonce;
}

/** Fractional indices compare by code unit, never by locale. */
export function byIndex(a: SyncElement, b: SyncElement): number {
  const ai = a.index ?? "";
  const bi = b.index ?? "";
  if (ai === bi) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  return ai < bi ? -1 : 1;
}

/**
 * Elements from elsewhere, cleaned up by the engine's `restore` with their place in the stack untouched. The
 * engine takes the list's order for the stacking order and renumbers what disagrees, as an edit that then wins
 * for everyone. The server sends rows as they were saved, and often only some of the board, so neither the
 * order nor a tie can be settled here: reconciling them with the whole board does that.
 */
export function restoreInPlace<T extends SyncElement>(elements: readonly SyncElement[], restore: (elements: SyncElement[]) => T[]): T[] {
  const sent = new Map(elements.map((e) => [e.id, e]));
  return restore([...elements].sort(byIndex)).map((e) => {
    const was = sent.get(e.id);
    if (!was?.index || was.index === e.index) return e;
    return { ...e, index: was.index, version: was.version, versionNonce: was.versionNonce, updated: was.updated };
  });
}
