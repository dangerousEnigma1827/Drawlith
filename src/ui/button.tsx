"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Button as AriaButton, Tooltip, TooltipTrigger, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { Icon, type IconName } from "./icons";

type Variant = "primary" | "secondary" | "quiet" | "danger" | "danger-solid";

const VARIANT: Record<Variant, string> = {
  // The one action a screen is for: the pen's cobalt, never a slab of white on the dark theme.
  primary: "bg-cobalt text-on-cobalt shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(10_12_20/0.2)] hover:bg-cobalt-hover active:brightness-95",
  secondary: "border border-rule bg-paper text-ink hover:border-rule-strong hover:bg-paper-2 active:bg-paper-3",
  quiet: "text-ink hover:bg-hover active:bg-press",
  danger: "text-danger hover:bg-danger/10 active:bg-danger/15",
  "danger-solid": "bg-danger text-white hover:bg-danger/90 dark:text-paper",
};

const SIZE = { sm: "h-8 px-3 text-[13px]", md: "h-9 px-3.5 text-[14px]", lg: "h-11 px-5 text-[15px]" } as const;

export function buttonClass(variant: Variant = "secondary", size: keyof typeof SIZE = "md", extra = "") {
  return `inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-[8px] font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${extra}`;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZE; icon?: IconName }) {
  return (
    <button type="button" {...props} className={buttonClass(variant, size, className)}>
      {icon && <Icon name={icon} size={18} className="-ml-0.5" />}
      {children}
    </button>
  );
}

export type TipPlacement = "top" | "bottom" | "left" | "right";

/**
 * A square icon control. Its tooltip names it, says what it does when that isn't obvious, and shows
 * its key. `tone` matches the surface it sits on: paper (documents) or inst (dark instruments).
 */
export function IconButton({
  icon,
  label,
  hint,
  shortcut,
  on,
  tooltip = "bottom",
  tone = "paper",
  className = "",
  size = 32,
  ...props
}: Omit<AriaButtonProps, "children" | "className"> & {
  icon: IconName;
  label: string;
  hint?: string;
  shortcut?: string;
  /** Toggled on: shown in cobalt. */
  on?: boolean;
  tooltip?: TipPlacement;
  tone?: "paper" | "inst";
  className?: string;
  size?: number;
}) {
  const surface =
    tone === "inst"
      ? on
        ? "bg-cobalt text-on-cobalt"
        : "text-on-inst data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule"
      : on
        ? "bg-cobalt-soft text-cobalt"
        : "text-ink data-[hovered]:bg-paper-2 data-[pressed]:bg-paper-3";
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        {...props}
        aria-label={label}
        aria-pressed={on}
        style={{ width: size, height: size }}
        className={`grid shrink-0 place-items-center rounded-[8px] outline-none transition-colors data-[disabled]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt ${surface} ${className}`}
      >
        <Icon name={icon} />
      </AriaButton>
      <Tip placement={tooltip} title={label} hint={hint} shortcut={shortcut} />
    </TooltipTrigger>
  );
}

/** Tooltips are small instruments: the name, an optional line on what it does, and the key. */
export function Tip({
  title,
  hint,
  shortcut,
  placement = "bottom",
}: {
  title: ReactNode;
  hint?: ReactNode;
  shortcut?: string;
  placement?: TipPlacement;
}) {
  return (
    <Tooltip
      placement={placement}
      offset={8}
      className="fade pointer-events-none max-w-64 rounded-[8px] bg-inst px-2.5 py-1.5 text-[13px] leading-[18px] text-on-inst shadow-inst"
    >
      <span className="flex items-center gap-3">
        <span className="font-semibold">{title}</span>
        {shortcut && <Keys combo={shortcut} tone="inst" className="ml-auto" />}
      </span>
      {hint && <span className="mt-0.5 block text-on-inst-muted">{hint}</span>}
    </Tooltip>
  );
}

/** "Ctrl+Shift+E" or "⌘⇧E" as separate keycaps. */
export function splitCombo(combo: string): string[] {
  if (combo.includes("+") && combo.length > 1) return combo.split(/\+(?=.)/);
  const mods = combo.match(/^[⌘⇧⌥⌃]+/)?.[0] ?? "";
  return [...mods, ...(combo.slice(mods.length) ? [combo.slice(mods.length)] : [])];
}

export function Keys({ combo, tone = "paper", className = "" }: { combo: string; tone?: "paper" | "inst"; className?: string }) {
  return (
    <kbd className={`inline-flex shrink-0 gap-1 ${className}`}>
      <span className="sr-only">{combo}</span>
      {splitCombo(combo).map((k, i) => (
        <span key={i} aria-hidden="true" className={`key ${tone === "inst" ? "key-inst" : ""}`}>
          {k}
        </span>
      ))}
    </kbd>
  );
}

export function Field({ className = "", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      {...props}
      className={`field h-10 w-full rounded-[8px] px-3 text-[15px] ${className}`}
    />
  );
}
