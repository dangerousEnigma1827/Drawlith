import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { placeCaret, type Point } from "./text-caret";

/**
 * Bridge to Excalidraw's built-in actions (styling, undo, grouping, alignment, zoom, ...),
 * so Drawlith's own interface runs exactly the engine's behaviour instead of re-implementing it.
 *
 * Excalidraw only exposes `registerAction`; every registered action's `keyTest` receives the
 * App instance, whose `actionManager` runs actions. We register one inert action and send one
 * synthetic key to capture it. Not public API: the package is pinned to an exact version and the
 * e2e suite drives the editor through this bridge, so an upgrade that breaks it fails loudly.
 */
export interface EngineAction {
  name: string;
  predicate?: (...args: unknown[]) => boolean;
}

export interface EngineApp {
  actionManager: {
    actions: Record<string, EngineAction>;
    executeAction(action: EngineAction, source?: "ui" | "keyboard" | "contextMenu" | "api" | "commandPalette", value?: unknown): void;
  };
  props: unknown;
  focusContainer(): void;
  togglePenMode(force: boolean | null): void;
  startTextEditing(opts: { sceneX: number; sceneY: number; container?: unknown; insertAtParentCenter?: boolean }): void;
  toggleLock(source?: "keyboard" | "ui"): void;
  addElementsFromPasteOrLibrary(opts: {
    elements: readonly unknown[];
    files: unknown;
    position: "center" | "cursor";
    fitToContent?: boolean;
  }): void;
}

export interface Engine {
  api: ExcalidrawImperativeAPI;
  app: EngineApp;
  /** Run a built-in action by name. Returns false if this engine version doesn't have it. */
  run(name: string, value?: unknown, source?: "ui" | "contextMenu"): boolean;
  /** Give the canvas keyboard focus back (after a pointer click on Drawlith chrome). */
  focus(): void;
  /** Start typing into a shape's label (or a text element): at the end, or at the point double-clicked. */
  editText(id: string, at?: Point): void;
  /** Start a new text at a point on the board, as the Text tool would; inside a group, if given. */
  addText(sceneX: number, sceneY: number, group?: string): void;
}

export function connectEngine(api: ExcalidrawImperativeAPI, container: HTMLElement): Promise<Engine> {
  return new Promise((resolve, reject) => {
    let app: EngineApp | null = null;
    api.registerAction({
      name: "drawlithBridge",
      label: "Drawlith",
      trackEvent: false,
      keyTest: (_event: unknown, _state: unknown, _elements: unknown, instance: EngineApp) => {
        app ??= instance;
        return false;
      },
      perform: () => false,
    } as never);

    const target = container.querySelector(".excalidraw-container") ?? container;
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified", bubbles: true }));

    // Assigned synchronously by keyTest during dispatchEvent above.
    const a = app as EngineApp | null;
    if (!a?.actionManager?.actions) {
      reject(new Error("Drawing engine bridge unavailable"));
      return;
    }
    resolve({
      api,
      app: a,
      run(name, value, source = "ui") {
        const action = a.actionManager.actions[name];
        if (!action) {
          console.warn(`[drawlith] engine has no action "${name}"`);
          return false;
        }
        a.actionManager.executeAction(action, source, value);
        return true;
      },
      focus: () => a.focusContainer(),
      addText(sceneX, sceneY, group) {
        // A new text joins the group being edited: start once the engine has rendered that.
        api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: group ?? null } as never });
        let tries = 0;
        const start = () => {
          if ((api.getAppState().editingGroupId ?? undefined) !== group && ++tries < 20) return void setTimeout(start, 16);
          a.startTextEditing({ sceneX, sceneY, insertAtParentCenter: false });
        };
        setTimeout(start, 0);
      },
      editText(id, at) {
        // After the engine has applied the selection that usually comes just before this.
        setTimeout(() => {
          const el = api.getSceneElements().find((e) => e.id === id);
          if (!el) return;
          // Alone in the selection (inside its group, if it has one), so the engine edits its own text.
          api.updateScene({ appState: { selectedElementIds: { [id]: true }, selectedGroupIds: {}, editingGroupId: el.groupIds[0] ?? null } as never });
          // The engine reads the selection from its rendered state: start once it has landed.
          let tries = 0;
          const start = () => {
            const ids = Object.keys(api.getAppState().selectedElementIds);
            if ((ids.length !== 1 || ids[0] !== id) && ++tries < 20) return void setTimeout(start, 16);
            a.startTextEditing({ sceneX: el.x + el.width / 2, sceneY: el.y + el.height / 2, container: el.type === "text" ? undefined : el });
            if (at) placeCaret(container, at);
          };
          start();
        }, 0);
      },
    });
  });
}
