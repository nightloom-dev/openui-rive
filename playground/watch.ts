// "Watch .riv": pick a local file via the File System Access API, poll its lastModified, and emit updated bytes.
// Chromium only; elsewhere `canWatch` is false and the sandbox shows no button.
export const POLL_MS = 300;

/** The slice of `FileSystemFileHandle` used here. */
export interface FileHandleLike { name: string; getFile(): Promise<{ lastModified: number; arrayBuffer(): Promise<ArrayBuffer> }> }

export const canWatch = (w: object = window) => 'showOpenFilePicker' in w;

/** Calls `onBytes` when the file's lastModified moves (the first read is the baseline: no call). Returns stop. */
export function watchFile(handle: FileHandleLike, onBytes: (riv: Uint8Array, name: string) => void, ms = POLL_MS): () => void {
  let seen: number | undefined;
  let busy = false; // a slow read must not stack up behind the timer
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const f = await handle.getFile();
      if (seen !== undefined && f.lastModified !== seen) onBytes(new Uint8Array(await f.arrayBuffer()), handle.name);
      seen = f.lastModified;
    } catch { /* file mid-write or gone: try again next tick */ } finally { busy = false; }
  };
  void tick();
  const id = setInterval(() => void tick(), ms);
  return () => clearInterval(id);
}

/** Opens the picker for one .riv and watches it. Rejects when the user cancels. */
export async function pickAndWatch(onBytes: (riv: Uint8Array, name: string) => void): Promise<{ name: string; stop: () => void }> {
  const [handle] = await (window as unknown as { showOpenFilePicker(o: object): Promise<FileHandleLike[]> })
    .showOpenFilePicker({ types: [{ description: 'Rive file', accept: { 'application/octet-stream': ['.riv'] } }] });
  return { name: handle!.name, stop: watchFile(handle!, onBytes) };
}
