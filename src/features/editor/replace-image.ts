import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImageElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

/** The middle of a picture, cut to the shape of the box it goes into. Null when it fits as it is. */
export function centredCrop(natural: { width: number; height: number }, box: { width: number; height: number }) {
  const want = box.width / box.height;
  const has = natural.width / natural.height;
  if (Math.abs(want / has - 1) < 0.005) return null;
  const width = has > want ? natural.height * want : natural.width;
  const height = has > want ? natural.height : natural.width / want;
  return { x: (natural.width - width) / 2, y: (natural.height - height) / 2, width, height, naturalWidth: natural.width, naturalHeight: natural.height };
}

/** Another picture in the same place: position, size, corners, turn and effects stay. */
export async function replaceImage(api: ExcalidrawImperativeAPI, id: string, file: File, register: (file: File) => Promise<string>) {
  const fileId = await register(file);
  const data = api.getFiles()[fileId];
  if (!data) throw new Error("unreadable");
  const picture = new Image();
  picture.src = data.dataURL;
  await picture.decode();
  api.updateScene({
    elements: api.getSceneElementsIncludingDeleted().map((e) =>
      e.id === id && e.type === "image"
        ? newElementWith(e as ExcalidrawImageElement, { fileId: fileId as never, status: "pending", crop: centredCrop({ width: picture.naturalWidth, height: picture.naturalHeight }, e) })
        : e,
    ),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  // Given again now that an element shows it, so the engine reads the picture in.
  api.addFiles([data]);
}
