import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { perFrame, setTarget } from "./chrome/per-frame";

let frames: (() => void)[] = [];
let selected = "a";
let release = () => {};
beforeEach(() => {
  frames = [];
  selected = "a";
  release = setTarget(() => selected);
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", (n: number) => n && (frames[n - 1] = () => {}));
});
afterEach(() => {
  release();
  vi.unstubAllGlobals();
});
const paint = () => frames.forEach((f, i) => ((frames[i] = () => {}), f()));
const control = () => {
  const apply = vi.fn();
  return { apply, ...perFrame<number>(apply) };
};

test("a burst is one change a frame, with the newest value", () => {
  const c = control();
  for (let i = 0; i < 200; i++) c.send(i);
  expect(c.apply).not.toHaveBeenCalled();
  paint();
  expect(c.apply.mock.calls).toEqual([[199, false]]);
  c.send(200);
  paint();
  expect(c.apply.mock.calls.at(-1)).toEqual([200, false]);
});

test("the end applies the last value at once, once, with nothing older after it", () => {
  const c = control();
  c.send(1);
  c.send(2);
  c.finish();
  c.finish();
  paint();
  expect(c.apply.mock.calls).toEqual([[2, true]]);
});

test("an end after the last frame still makes the undo step", () => {
  const c = control();
  c.send(1);
  paint();
  c.finish();
  expect(c.apply.mock.calls).toEqual([[1, false], [1, true]]);
});

test("nothing waiting lands on what is selected next", () => {
  const c = control();
  c.send(1);
  selected = "b";
  paint();
  c.finish();
  c.send(2);
  selected = "c";
  c.finish();
  paint();
  expect(c.apply).not.toHaveBeenCalled();
});
