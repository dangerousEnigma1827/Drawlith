"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { Button } from "@/ui/button";
import { useAssets } from "../assets";
import { linkedUse } from "../components";
import { Section, type Run } from "./panel-parts";

/** For one use of a component of yours: give its changes to the others, or take the newer version. */
export function ComponentControls({ selected, all, run }: { selected: readonly ExcalidrawElement[]; all: readonly ExcalidrawElement[]; run: Run }) {
  const components = useAssets("component");
  const use = linkedUse(selected, all);
  const component = use && components.find((c) => c.id === use.component);
  if (!use || !component) return null;
  const old = use.v < component.data.v;
  return (
    <Section title="Component" value={component.name}>
      {old && <p className="text-[13px] text-muted">The component has changed since this was placed.</p>}
      <div className="flex flex-wrap gap-1.5">
        {old && (
          <Button variant="primary" size="sm" onClick={() => run("drawlith:component", "latest")}>
            Get the new version
          </Button>
        )}
        <Button variant="quiet" size="sm" title="This becomes the component. The others on this board follow, keeping their place and any words changed in them." onClick={() => run("drawlith:component", "update")}>
          Update all from this
        </Button>
        <Button variant="quiet" size="sm" title="It stays as it is and no longer follows the component." onClick={() => run("drawlith:component", "unlink")}>
          Unlink
        </Button>
      </div>
    </Section>
  );
}
