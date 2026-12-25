import { expect, test, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({ CaptureUpdateAction: {}, newElementWith: Object.assign }));
import { centredCrop } from "./replace-image";

test("a replacement is cut from its middle to the old picture's shape", () => {
  expect(centredCrop({ width: 400, height: 200 }, { width: 100, height: 100 })).toEqual({ x: 100, y: 0, width: 200, height: 200, naturalWidth: 400, naturalHeight: 200 });
  expect(centredCrop({ width: 200, height: 400 }, { width: 200, height: 100 })).toMatchObject({ x: 0, y: 150, width: 200, height: 100 });
  expect(centredCrop({ width: 800, height: 600 }, { width: 80, height: 60 })).toBeNull();
});
