"use client";

/** The tabs in a side panel's header. Arrow keys move between them. */
export function Tabs<T extends string>({ label, value, tabs, onChange, className = "" }: { label: string; value: T; tabs: readonly (readonly [T, string])[]; onChange(t: T): void; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={`-ml-2 flex flex-1 self-stretch ${className}`}>
      {tabs.map(([id, name], i) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          tabIndex={value === id ? 0 : -1}
          onClick={() => onChange(id)}
          onKeyDown={(e) => {
            const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            if (!by) return;
            const to = (i + by + tabs.length) % tabs.length;
            onChange(tabs[to][0]);
            (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
          }}
          className={`relative rounded-[8px] px-2 text-[15px] font-semibold outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-cobalt ${
            value === id ? "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-cobalt" : "text-muted hover:text-ink"
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
