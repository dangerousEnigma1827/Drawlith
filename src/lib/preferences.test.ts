import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ getSession: vi.fn(), getUser: vi.fn(), updateUser: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ supabase: () => ({ auth }) }));

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
});
vi.stubGlobal("document", { documentElement: { classList: { toggle() {} } } });

/** Signed in; the account holds `saved`, whatever the session in this browser remembers of it. */
let account: { id: string; user_metadata: { drawlith_prefs?: Record<string, unknown> } };
const signIn = (id: string, saved?: Record<string, unknown>) => {
  account = { id, user_metadata: { drawlith_prefs: saved } };
  auth.getSession.mockResolvedValue({ data: { session: { user: { id } } } });
  auth.getUser.mockImplementation(async () => ({ data: { user: account }, error: null }));
};
const online = () =>
  auth.updateUser.mockImplementation(async ({ data }: { data: { drawlith_prefs: Record<string, unknown> } }) => {
    account = { ...account, user_metadata: JSON.parse(JSON.stringify(data)) };
    return { error: null };
  });
const offline = () => {
  auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("offline") });
  auth.updateUser.mockResolvedValue({ error: new Error("offline") });
};
const inAccount = () => account.user_metadata.drawlith_prefs!;
const settled = () => new Promise((r) => setTimeout(r));
const fresh = () => (vi.resetModules(), import("./preferences"));

beforeEach(() => {
  kept.clear();
  for (const f of Object.values(auth)) f.mockReset();
  online();
});

it("a change made offline survives a restart and is sent later, not undone by the account's older copy", async () => {
  let p = await fresh();
  signIn("ann", { favouriteShapes: [] });
  await p.pullPreferences("ann");
  offline();
  p.changePreferences({ favouriteShapes: ["star"] });
  await settled();
  p = await fresh();
  online();
  signIn("ann", { favouriteShapes: [] });
  await p.pullPreferences("ann");
  expect(p.readPreferences().favouriteShapes).toEqual(["star"]);
  expect(inAccount().favouriteShapes).toEqual(["star"]);
  // Caught up: the account decides again.
  signIn("ann", { favouriteShapes: ["cloud"] });
  await p.pullPreferences("ann");
  expect(p.readPreferences().favouriteShapes).toEqual(["cloud"]);
});

it("a change made while an expired sign-in can't be renewed is kept for later", async () => {
  const p = await fresh();
  auth.getSession.mockResolvedValue({ data: { session: null } });
  await p.pullPreferences("ann");
  p.changePreferences({ firstShape: "star" });
  await settled();
  signIn("ann", { firstShape: "cloud" });
  await p.pullPreferences("ann");
  expect(p.readPreferences().firstShape).toBe("star");
  expect(inAccount().firstShape).toBe("star");
});

it("two devices that changed different things both keep them", async () => {
  const p = await fresh();
  signIn("ann", {});
  await p.pullPreferences("ann");
  // Another device, after this one read the account.
  signIn("ann", { firstShape: "cloud", newStyles: { text: { fontSize: 28 } } });
  p.changePreferences({ favouriteShapes: ["star"] });
  await settled();
  expect(p.readPreferences()).toMatchObject({ firstShape: "cloud", favouriteShapes: ["star"], newStyles: { text: { fontSize: 28 } } });
  expect(inAccount()).toMatchObject({ firstShape: "cloud", favouriteShapes: ["star"], newStyles: { text: { fontSize: 28 } } });
});

it("another account's own choices win over what someone else left behind here", async () => {
  const p = await fresh();
  signIn("ann");
  await p.pullPreferences("ann");
  offline();
  await p.savePreferences({ ...p.readPreferences(), firstShape: "star" });
  signIn("bob", { firstShape: "cloud" });
  await p.pullPreferences("bob");
  expect(p.readPreferences().firstShape).toBe("cloud");
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it("a guest's choices go with them into a new account, but not over those of one that has its own", async () => {
  const p = await fresh();
  await p.pullPreferences(null);
  p.changePreferences({ firstShape: "star" });
  await settled();
  signIn("ann");
  await p.pullPreferences("ann");
  expect(inAccount().firstShape).toBe("star");

  const q = await fresh();
  kept.clear();
  await q.pullPreferences(null);
  q.changePreferences({ firstShape: "star" });
  signIn("bob", { firstShape: "cloud" });
  await q.pullPreferences("bob");
  expect(q.readPreferences().firstShape).toBe("cloud");
  expect(inAccount().firstShape).toBe("cloud");
});

it("quick changes end with the newest in the account, and leave the dashboard's sorting alone", async () => {
  const p = await fresh();
  signIn("ann");
  await p.pullPreferences("ann");
  kept.set("drawlith:sort", "name");
  p.changePreferences({ firstShape: "star" });
  p.changePreferences({ firstShape: "cloud" });
  await vi.waitFor(() => expect([...kept.keys()].filter((k) => k.includes("pending"))).toEqual([]));
  expect(inAccount().firstShape).toBe("cloud");
  expect(kept.get("drawlith:sort")).toBe("name");
});

it("keeps only valid styles for new things, and a valid arrangement of your own", async () => {
  const { clean } = await fresh();
  const p = clean({
    newStyles: { shape: { strokeColor: "#ff0000", backgroundColor: "url(x)", strokeWidth: "4", opacity: 0 }, text: { fontSize: 9999 }, line: { startArrowhead: null }, other: { opacity: 50 } },
    ownWorkspace: { toolOrder: ["eraser"], favouriteShapes: ["star", 4] },
  });
  expect(p.newStyles).toEqual({ shape: { strokeColor: "#ff0000" }, line: { startArrowhead: null } });
  expect(p.ownWorkspace!.toolOrder).toHaveLength(p.toolOrder.length);
  expect(p.ownWorkspace!.favouriteShapes).toEqual(["star"]);
  expect(clean({}).ownWorkspace).toBeUndefined();
});

it("the styles of two kinds set on two devices are both kept", async () => {
  const p = await fresh();
  signIn("ann", {});
  await p.pullPreferences("ann");
  signIn("ann", { newStyles: { text: { fontSize: 28 }, line: { opacity: 50 } } });
  p.changePreferences({ newStyles: { shape: { strokeColor: "#e03131" } } });
  await settled();
  expect(inAccount().newStyles).toEqual({ text: { fontSize: 28 }, line: { opacity: 50 }, shape: { strokeColor: "#e03131" } });
  // Taking one back takes back that one.
  p.changePreferences({ newStyles: { ...p.readPreferences().newStyles, text: undefined } });
  await settled();
  expect(inAccount().newStyles).toEqual({ line: { opacity: 50 }, shape: { strokeColor: "#e03131" } });
});

it("what one person changed offline outlasts another using the same browser", async () => {
  const p = await fresh();
  signIn("ann", {});
  await p.pullPreferences("ann");
  offline();
  p.changePreferences({ firstShape: "star" });
  await settled();
  online();
  signIn("bob", { firstShape: "cloud" });
  await p.pullPreferences("bob");
  p.changePreferences({ favouriteShapes: ["heart"] });
  await settled();
  expect(inAccount()).toMatchObject({ firstShape: "cloud", favouriteShapes: ["heart"] });
  signIn("ann", { favouriteShapes: ["circle"] });
  await p.pullPreferences("ann");
  expect(inAccount()).toMatchObject({ firstShape: "star", favouriteShapes: ["circle"] });
  expect(p.readPreferences()).toMatchObject({ firstShape: "star", favouriteShapes: ["circle"] });
});

it("a change made while another is being sent is sent too", async () => {
  const p = await fresh();
  signIn("ann", {});
  await p.pullPreferences("ann");
  const send = auth.updateUser.getMockImplementation()!;
  auth.updateUser.mockImplementationOnce(async (x) => {
    p.changePreferences({ favouriteShapes: ["heart"] });
    return send(x);
  });
  p.changePreferences({ firstShape: "star" });
  await settled();
  expect(inAccount()).toMatchObject({ firstShape: "star", favouriteShapes: ["heart"] });
});
