// Node only (imports node:fs): keeps uploads in a local folder for development.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { ImageStore } from "./store";

const TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };

export function folderStore(dir: string): ImageStore {
  const root = resolve(dir);
  const pathFor = (key: string) => {
    const p = resolve(join(root, key));
    if (!p.startsWith(root)) throw new Error("Bad image key");
    return p;
  };
  return {
    async put(key, body) {
      const p = pathFor(key);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, new Uint8Array(body));
    },
    async get(key) {
      try {
        const buf = await readFile(pathFor(key));
        const ext = key.split(".").pop() ?? "";
        return { body: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, contentType: TYPES[ext] ?? "application/octet-stream" };
      } catch {
        return null;
      }
    },
  };
}
