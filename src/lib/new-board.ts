const key = (id: string) => `drawlith:made:${id}`;

/** The address of a board that doesn't exist yet. This tab notes that it made the id, so nobody has to be asked whether it is taken. */
export function newBoardUrl(folderId?: string | null, id: string = crypto.randomUUID()) {
  sessionStorage.setItem(key(id), "1");
  return `/board?id=${id}&new=1${folderId ? `&folder=${folderId}` : ""}`;
}
export const madeHere = (id: string) => sessionStorage.getItem(key(id)) !== null;
