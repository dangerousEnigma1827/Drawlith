import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "quiet" | "danger";

const styles: Record<Variant, string> = {
  primary: "bg-graphite text-stone hover:opacity-90",
  quiet: "text-graphite hover:bg-rule/60",
  danger: "text-danger hover:bg-danger/10",
};

export function Button({
  variant = "quiet",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 ${styles[variant]} ${className}`}
    />
  );
}

export function Field(props: React.ComponentProps<"input">) {
  return (
    <input
      {...props}
      className={`h-10 w-full rounded-md border border-rule bg-paper px-3 text-[15px] text-graphite placeholder:text-pencil focus:border-graphite focus:outline-none ${props.className ?? ""}`}
    />
  );
}
