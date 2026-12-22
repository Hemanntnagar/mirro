import { createHash } from "node:crypto";
import Redis from "ioredis";
import { Doc, encodeStateAsUpdate } from "yjs";
import { operation } from "@mirro/contracts";

// Build an independent update from the authorized SQL event range. Each
// writer's stamp is unique, so concurrent edits never overwrite other fields.
export function encodeDelta(updates) {
  const doc = new Doc();
  try {
    const edits = doc.getMap("edits");
    doc.transact(() => {
      for (const value of updates) {
        const edit = operation.parse(value);
        edits.set(edit.stamp, edit);
      }
    });
    return Buffer.from(encodeStateAsUpdate(doc)).toString("base64");
  } finally {
    doc.destroy();
  }
}

// Cache only the encoding of a previously authorized response. Never use a
// cache hit to skip a grant check or to decide which events a client can see.
export function deltaEncoder(url) {
  if (!url) return encodeDelta;
  const cache = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 300,
  });
  cache.on("error", () => console.warn("Delta cache unavailable"));
  return async (updates) => {
    const key =
      "mirro:delta:v1:" +
      createHash("sha256").update(JSON.stringify(updates)).digest("hex");
    const hit = await cache.get(key).catch(() => null);
    if (hit) return hit;
    const encoded = encodeDelta(updates);
    if (encoded.length < 512000)
      await cache.set(key, encoded, "EX", 30, "NX").catch(() => {});
    return encoded;
  };
}
