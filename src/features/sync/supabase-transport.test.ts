import type { PostgrestError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_SESSION, signedInFetch } from "@/lib/supabase/client";
import { explainFailure, toSyncError } from "./supabase-transport";

type Role = { data: string | null; error: { code: string; message: string } | null };
const server = vi.hoisted(() => ({ user: "me", role: { data: null, error: null } as unknown }));
const answer = (role: Role) => void (server.role = role);

vi.mock("@/lib/supabase/client", async (original) => ({
  ...(await original<typeof import("@/lib/supabase/client")>()),
  supabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: server.user } } } }),
      refreshSession: async () => ({}),
    },
    rpc: async () => server.role,
  }),
}));

const failure = (code: string, message: string) => ({ code, message }) as PostgrestError;
const refused = failure("42501", "permission denied for function push_elements");
const kind = async (e = refused) => (await explainFailure(e, "board", "me")).kind;

describe("explainFailure", () => {
  beforeEach(() => {
    server.user = "me";
    answer({ data: null, error: null });
  });

  it("reports lost access only when the server says there is no edit role", async () => {
    expect(await kind()).toBe("forbidden");
    answer({ data: "viewer", error: null });
    expect(await kind()).toBe("forbidden");
  });

  it("keeps retrying when the role is still there, or can't be asked", async () => {
    answer({ data: "editor", error: null });
    expect(await kind()).toBe("other");
    answer({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
    expect(await kind()).toBe("network");
    answer({ data: null, error: { code: "42501", message: "permission denied for function scene_role" } });
    expect(await kind()).toBe("auth");
  });

  it("takes another account in this browser, and an expired token, for a sign-in matter", async () => {
    server.user = "someone else";
    expect(await kind()).toBe("auth");
    expect(await kind(failure("PGRST303", "JWT expired"))).toBe("auth");
    expect(toSyncError({ code: "", message: `TypeError: ${NO_SESSION}` }).kind).toBe("auth");
  });
});

describe("signedInFetch", () => {
  it("never sends data requests as nobody, and lets signing in through", async () => {
    const sent: string[] = [];
    const send = (async (input: RequestInfo | URL) => {
      sent.push(String(input));
      return new Response("ok");
    }) as typeof fetch;
    const go = (path: string, token: string) =>
      signedInFetch("public", send)(`https://x.supabase.co${path}`, { headers: { Authorization: `Bearer ${token}` } });

    await expect(go("/rest/v1/rpc/push_elements", "public")).rejects.toThrow(NO_SESSION);
    await expect(go("/storage/v1/object/scenes/a", "public")).rejects.toThrow(NO_SESSION);
    expect(sent).toEqual([]);
    await go("/auth/v1/token", "public");
    await go("/rest/v1/rpc/push_elements", "a-user-token");
    expect(sent).toHaveLength(2);
  });
});
