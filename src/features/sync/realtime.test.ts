import { afterEach, beforeEach, expect, test, vi } from "vitest";

const sent: { event: string; payload: { elements?: { id: string; version: number }[] } }[] = [];
vi.mock("@/lib/supabase/client", () => ({
  supabase: () => ({
    realtime: { setAuth: async () => {} },
    removeChannel: async () => {},
    channel: () => {
      const c = { on: () => c, subscribe: (f: (s: string) => void) => (f("SUBSCRIBED"), c), track: async () => {}, presenceState: () => ({}), send: async (m: (typeof sent)[number]) => void sent.push(m) };
      return c;
    },
  }),
}));
const { joinScene } = await import("./realtime");
const none = { onPeers() {}, onPointer() {}, onElements() {}, onPullHint() {}, onConnection() {} };
const el = (version: number, id = "a", text = "") => ({ id, version, versionNonce: 1, isDeleted: false, text }) as never;

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
});
afterEach(() => vi.useRealTimers());

test("a drag reaches others a few times a second, and its end always does", async () => {
  const room = await joinScene("s", { sessionId: "1", userId: "u", name: "", color: "" }, true, none);
  for (let v = 1; v <= 60; v++) {
    expect(room.sendElements([el(v)])).toBe(true);
    vi.advanceTimersByTime(5);
  }
  vi.advanceTimersByTime(100);
  expect(sent.length).toBeLessThanOrEqual(8);
  expect(sent[0].payload.elements![0].version).toBe(1);
  expect(sent.at(-1)!.payload.elements).toEqual([expect.objectContaining({ id: "a", version: 60 })]);
});

test("leaving sends what waits, and too much asks for a pull instead", async () => {
  const room = await joinScene("s", { sessionId: "1", userId: "u", name: "", color: "" }, true, none);
  room.sendElements([el(1)]);
  room.sendElements([el(2, "b")]);
  await room.leave();
  expect(sent.at(-1)!.payload.elements![0].id).toBe("b");
  expect(room.sendElements([el(3, "c", "x".repeat(200_001))])).toBe(false);
});
