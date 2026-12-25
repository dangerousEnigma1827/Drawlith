/** Hidden in the Layers list (see layers.ts): kept and synced, but not drawn anywhere. */
export const isHiddenLayer = (e: object) => !!(e as { customData?: { drawlithHide?: unknown } }).customData?.drawlithHide;
