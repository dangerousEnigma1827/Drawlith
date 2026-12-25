"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { buttonClass, Tip } from "@/ui/button";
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
          <Act primary label="Get the latest" hint="This one takes the component's changes. Words you changed in it stay." onPress={() => run("drawlith:component", "latest")} />
        )}
        <Act label="Update component" hint="This becomes the component. The others on this board follow, keeping their place and any words changed in them." onPress={() => run("drawlith:component", "update")} />
        <Act label="Unlink" hint="It stays as it is and no longer follows the component." onPress={() => run("drawlith:component", "unlink")} />
      </div>
    </Section>
  );
}

function Act({ label, hint, primary, onPress }: { label: string; hint: string; primary?: boolean; onPress(): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton onPress={onPress} className={buttonClass(primary ? "primary" : "secondary", "sm", "outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt")}>
        {label}
      </AriaButton>
      <Tip placement="top" title={label} hint={hint} />
    </TooltipTrigger>
  );
}
