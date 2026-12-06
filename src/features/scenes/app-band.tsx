"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { supabase } from "@/lib/supabase/client";
import { useTheme } from "@/lib/theme";
import { Keys } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { DropMenu } from "@/ui/menu";
import { Mark } from "@/ui/wordmark";

/**
 * The command band: the one dark instrument on every page outside the board. It holds what you
 * reach for first (search, a new board) and your account; places live on the paper below it.
 */
export function AppBand({ email, search, onNew }: { email: string; search?: ReactNode; onNew?: () => void }) {
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  return (
    <header className="sticky top-0 z-30 bg-inst text-on-inst">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-3 sm:px-5 lg:px-8">
        <Link
          href="/"
          aria-label="Drawlith: all boards"
          className="flex shrink-0 items-center gap-2.5 rounded-[8px] p-1 outline-none focus-visible:outline-2 focus-visible:outline-cobalt"
        >
          <Mark size={30} />
          <span className="display hidden text-[19px] font-semibold sm:block">Drawlith</span>
        </Link>
        <div className="flex min-w-0 flex-1 justify-center">{search}</div>
        {onNew && (
          <AriaButton
            onPress={onNew}
            aria-label="New board"
            className="flex h-10 shrink-0 items-center gap-2 rounded-[8px] bg-on-inst px-3 text-[14px] font-semibold text-inst outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-on-inst/90 sm:px-4"
          >
            <Icon name="plus" size={18} />
            <span className="hidden sm:inline">New board</span>
            <span className="hidden lg:contents">
              <Keys combo="N" />
            </span>
          </AriaButton>
        )}
        <DropMenu
          label="Account"
          trigger={
            <AriaButton
              aria-label="Account and theme"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-inst-2 text-[15px] font-semibold uppercase outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-rule aria-expanded:bg-inst-rule"
            >
              {email.trim()[0] ?? "?"}
            </AriaButton>
          }
          items={[
            { heading: email },
            { id: "theme", label: "Dark theme", icon: "moon", checked: theme === "dark" },
            { id: "trash", label: "Trash", icon: "trash" },
            "separator",
            { id: "signout", label: "Sign out", icon: "signout" },
          ]}
          onAction={async (id) => {
            if (id === "theme") setTheme(theme === "dark" ? "light" : "dark");
            if (id === "trash") router.push("/trash");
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
  return (
    <form role="search" className="group relative w-full max-w-[560px]" onSubmit={(e) => e.preventDefault()}>
      <Icon
        name="search"
        size={18}
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-on-inst-muted group-focus-within:text-muted"
      />
      <input
        ref={inputRef}
        type="search"
        placeholder="Search boards and the words in them"
        aria-label="Search boards"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-[10px] bg-inst-2 pr-10 pl-11 text-[15px] text-on-inst outline-none placeholder:text-on-inst-muted focus:bg-paper focus:text-ink focus:ring-2 focus:ring-cobalt focus:placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-[6px] text-muted hover:bg-paper-2 hover:text-ink"
        >
          <Icon name="close" size={16} />
        </button>
      ) : (
        <Keys combo="/" tone="inst" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 group-focus-within:hidden max-sm:hidden" />
      )}
    </form>
  );
}
