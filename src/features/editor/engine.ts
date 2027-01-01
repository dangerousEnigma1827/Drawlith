import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { mutateElement } from "@excalidraw/excalidraw";
import { newLabel } from "./autosize";
import { capsOf, GUARDED, isInternalGroup, permits } from "./capabilities";
import { chosenIds } from "./editor-ui";
import { bindsText, joined, middleOf } from "./free-text";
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

interface EngineApp {
  actionManager: {
    actions: Record<string, EngineAction>;
    executeAction(action: EngineAction, source?: "ui" | "keyboard" | "contextMenu" | "api" | "commandPalette", value?: unknown): void;
  };
  props: unknown;
  state: { gridSize: number };
  scene: { getNonDeletedElementsMap(): unknown; /** A new number whenever anything on the board changes. */ getSceneNonce(): number | undefined };
  /**
   * How the engine's own actions finish. Unlike `updateScene`, it records undo for elements that were
   * changed in place, or in earlier steps that were not recorded (a slider being dragged).
   */
  syncActionResult(result: { elements: readonly unknown[]; captureUpdate: unknown }): void;
  /** The step positions round to while moving, drawing and resizing; null for none. */
  getEffectiveGridSize(): number | null;
  focusContainer(): void;
  /** The topmost element at a point of the board, as a click would pick it. */
  getElementAtPosition(x: number, y: number): ExcalidrawElement | null;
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

export function connectEngine(api: ExcalidrawImperativeAPI, container: HTMLElement, snapsToGrid: () => boolean): Promise<Engine> {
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
    // The engine snaps to the grid whenever it shows it. Drawlith has a switch for each.
    a.getEffectiveGridSize = () => (snapsToGrid() ? a.state.gridSize : null);
    // It also turns the grid off with Snap to objects on, and the other way round: leave the other as it was.
    for (const [name, other] of [["gridMode", "objectsSnapModeEnabled"], ["objectsSnapMode", "gridModeEnabled"]] as const) {
      const action = a.actionManager.actions[name] as EngineAction & { perform(...args: unknown[]): { appState: Record<string, unknown> } };
      api.registerAction({
        ...action,
        perform: (elements: unknown, appState: Record<string, unknown>, ...rest: unknown[]) => {
          const result = action.perform(elements, appState, ...rest);
          return { ...result, appState: { ...result.appState, [other]: appState[other] } };
        },
      } as never);
    }
    // Keys, menus, the command palette and the panel all end here: what the selection can't take is not done to it.
    for (const name of GUARDED) {
      const action = a.actionManager.actions[name] as (EngineAction & { perform(...args: unknown[]): unknown }) | undefined;
      if (!action) continue;
      api.registerAction({
        ...action,
        perform: (elements: unknown, appState: AppState, ...rest: unknown[]) => {
          const ids = chosenIds(appState);
          const all = api.getSceneElements();
          const chosen = all.filter((e) => ids[e.id]);
          const byId = new Map(all.map((e) => [e.id, e]));
          if (chosen.length && !permits(capsOf(chosen, byId, appState.editingGroupId), name, rest[0])) return false;
          // Ungrouping takes apart the groups you made, never a note or a library shape among them.
          if (name === "ungroup") appState = { ...appState, selectedGroupIds: Object.fromEntries(Object.entries(appState.selectedGroupIds).filter(([g]) => !isInternalGroup(g, all))) };
          return action.perform(elements, appState, ...rest);
        },
      } as never);
    }
    let editing: string | null = null;
    resolve({
      api,
      app: a,
      run(name, value, source = "ui") {
        const action = a.actionManager.actions[name];
        if (!action) {
          console.warn(`[drawlith] engine has no action "${name}"`);
          return false;
        }
        // A text put into a shape starts there like one written in it.
        if (name === "bindText") for (const e of api.getSceneElements()) if (api.getAppState().selectedElementIds[e.id]) newLabel(e);
        // Asked for, so it stays (see free-text.ts).
        if (name === "bindText" || name === "wrapTextInContainer")
          for (const e of api.getSceneElements()) if (e.type === "text" && api.getAppState().selectedElementIds[e.id]) mutateElement(e, { customData: joined(e) }, false);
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
          const asked = api.getSceneElements().find((e) => e.id === id);
          if (!asked) return;
          // A shape has no text of its own: write in the one over its middle, if there is one.
          const middle = asked.type !== "text" && !bindsText(asked, new Map(api.getSceneElements().map((e) => [e.id, e]))) ? middleOf(asked, api.getSceneElements()) : null;
          const over = middle && a.getElementAtPosition(middle.x, middle.y);
          const el = over?.type === "text" ? over : asked;
          const { id: target, groupIds } = el;
          // A quick double-click asks twice, and a second editor on the same text would close both. The
          // engine's state may not have caught up yet, so look for the editor itself.
          const open = () => (editing === target || editing === id) && !!container.querySelector("textarea.excalidraw-wysiwyg");
          if (open()) return void (at && placeCaret(container, at));
          // Alone in the selection (inside its group, if it has one), so the engine edits its own text.
          api.updateScene({ appState: { selectedElementIds: { [target]: true }, selectedGroupIds: {}, editingGroupId: groupIds[0] ?? null } as never });
          // The engine reads the selection from its rendered state: start once it has landed.
          let tries = 0;
          const start = () => {
            const ids = Object.keys(api.getAppState().selectedElementIds);
            if ((ids.length !== 1 || ids[0] !== target) && ++tries < 20) return void setTimeout(start, 16);
            if (open()) return void (at && placeCaret(container, at));
            editing = target;
            a.startTextEditing({ sceneX: el.x + el.width / 2, sceneY: el.y + el.height / 2, container: el.type === "text" ? undefined : el });
            if (at) placeCaret(container, at);
          };
          start();
        }, 0);
      },
    });
  });
}
