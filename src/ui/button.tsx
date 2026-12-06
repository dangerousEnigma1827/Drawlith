"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Button as AriaButton, Tooltip, TooltipTrigger, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { Icon, type IconName } from "./icons";

type Variant = "primary" | "quiet" | "outline" | "danger";

const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-bed hover:bg-ink/88",
  quiet: "text-ink hover:bg-bed-2",
  outline: "border border-rule bg-plate text-ink hover:border-ink",
  danger: "text-danger hover:bg-danger/10",
};

const SIZE = { sm: "h-7 px-2.5 text-[13px]", md: "h-8 px-3 text-[13px]", lg: "h-10 px-4 text-[15px]" } as const;

export function buttonClass(variant: Variant = "quiet", size: keyof typeof SIZE = "md", extra = "") {
  return `inline-flex shrink-0 select-none items-center justify-center gap-1.5 rounded-[4px] font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 ${VARIANT[variant]} ${SIZE[size]} ${extra}`;
}

export function Button({
  variant = "quiet",
  size = "md",
  icon,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZE; icon?: IconName }) {
  return (
    <button type="button" {...props} className={buttonClass(variant, size, className)}>
      {icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

/** A square icon control with a tooltip that names it (and its shortcut). */
export function IconButton({
  icon,
  label,
  shortcut,
  on,
  tooltip = "bottom",
  className = "",
  size = 32,
  ...props
}: Omit<AriaButtonProps, "children" | "className"> & {
  icon: IconName;
  label: string;
  shortcut?: string;
  /** Active state: shown with the highlighter swipe. */
  on?: boolean;
  tooltip?: "top" | "bottom" | "left" | "right";
  className?: string;
  size?: number;
}) {
  return (
    <TooltipTrigger delay={450} closeDelay={0}>
      <AriaButton
        {...props}
        aria-label={label}
        aria-pressed={on}
        data-on={on ? "true" : undefined}
        style={{ width: size, height: size }}
        className={`swipe grid shrink-0 place-items-center rounded-[4px] text-ink outline-none transition-colors data-[hovered]:bg-bed-2 data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink data-[disabled]:opacity-35 ${className}`}
      >
        <Icon name={icon} />
      </AriaButton>
      <Tip placement={tooltip}>
        {label}
        {shortcut && <Kbd className="ml-2 text-bed/70">{shortcut}</Kbd>}
      </Tip>
    </TooltipTrigger>
  );
}

export function Tip({ children, placement = "bottom" }: { children: ReactNode; placement?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip
      placement={placement}
      offset={6}
      className="pop-in pointer-events-none rounded-[3px] bg-ink px-2 py-1 text-[12px] leading-4 font-medium text-bed"
    >
      {children}
    </Tooltip>
  );
}

export function Field({ className = "", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      {...props}
      className={`h-9 w-full rounded-[4px] border border-rule bg-plate px-3 text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none ${className}`}
    />
  );
}

export function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <kbd className={`text-[11px] font-medium tracking-wide ${className}`}>{children}</kbd>;
}
