"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { supabase } from "@/lib/supabase/client";
import { useTheme } from "@/lib/theme";
import { useMedia } from "@/lib/use-media";
import { Keys } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { DropMenu } from "@/ui/menu";
import { Mark, Name } from "@/ui/wordmark";

/**
 * The workspace's top line, on the same table as the boards (no slab of colour above them): the
 * name, search in the middle, the one primary action (a new board, in cobalt) and your account.
 */
export function AppBand({ email, search, onNew }: { email: string; search?: ReactNode; onNew?: () => void }) {
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-table/90 backdrop-blur-md backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-3 sm:px-5 lg:px-8">
        <Link
          href="/"
          aria-label="Drawlith: all boards"
          className="flex shrink-0 items-center gap-2.5 rounded-[8px] p-1 outline-none focus-visible:outline-2 focus-visible:outline-cobalt"
        >
          <Mark size={30} />
          <Name className="hidden sm:block" />
        </Link>
        <div className="flex min-w-0 flex-1 justify-center">{search}</div>
        {onNew && (
          <AriaButton
            onPress={onNew}
            aria-label="New board"
            className="flex h-10 shrink-0 items-center gap-2 rounded-[9px] bg-cobalt pr-2 pl-3 text-[14px] font-semibold text-on-cobalt shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(10_12_20/0.2)] outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-cobalt-hover data-[pressed]:brightness-95 max-sm:pr-3 sm:pl-3"
          >
            <Icon name="plus" size={18} />
            <span className="hidden sm:inline">New board</span>
            <kbd aria-hidden="true" className="ml-0.5 hidden h-[22px] min-w-[22px] place-items-center rounded-[5px] bg-[rgb(255_255_255/0.18)] px-1.5 text-[12px] font-semibold lg:grid dark:bg-[rgb(13_16_32/0.14)]">
              N
            </kbd>
          </AriaButton>
        )}
        <DropMenu
          label="Account"
          trigger={
            <AriaButton
              aria-label="Account and theme"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-3 text-[14px] font-semibold text-ink uppercase ring-1 ring-rule outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:ring-rule-strong aria-expanded:ring-rule-strong"
            >
              {email.trim()[0] ?? "?"}
            </AriaButton>
          }
          items={[
            { heading: email },
            { id: "theme", label: "Dark theme", icon: "moon", checked: theme === "dark" },
            { id: "settings", label: "Settings", icon: "sliders" },
            { id: "trash", label: "Trash", icon: "trash" },
            "separator",
            { id: "signout", label: "Sign out", icon: "signout" },
          ]}
          onAction={async (id) => {
            if (id === "theme") setTheme(theme === "dark" ? "light" : "dark");
            if (id === "trash") router.push("/trash");
            if (id === "settings") router.push("/settings");
            if (id === "signout") {
              await supabase().auth.signOut();
              router.replace("/login");
            }
          }}
        />
      </div>
    </header>
  );
}

/** The search field that sits in the band. Focused, it turns to paper: you're writing now. */
export function BandSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange(v: string): void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const wide = useMedia("(min-width: 640px)");
  return (
    <form role="search" className="group relative w-full max-w-[560px]" onSubmit={(e) => e.preventDefault()}>
      <Icon
        name="search"
        size={18}
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted group-focus-within:text-ink"
      />
      <input
        ref={inputRef}
        type="search"
        placeholder={wide ? "Search boards and the words in them" : "Search boards"}
        aria-label="Search boards"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field h-10 w-full rounded-[10px] bg-paper pr-10 pl-11 text-[15px] [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-[6px] text-muted hover:bg-hover hover:text-ink"
        >
          <Icon name="close" size={16} />
        </button>
      ) : (
        <Keys combo="/" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 group-focus-within:hidden max-sm:hidden" />
      )}
    </form>
  );
}
