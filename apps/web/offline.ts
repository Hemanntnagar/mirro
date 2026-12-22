import { Doc } from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
type Edit = { op: string; clock: number };
export async function openOutbox(key: string) {
  const doc = new Doc();
  const edits = doc.getMap<Edit>("pending");
  const db = new IndexeddbPersistence(key, doc);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.whenSynced,
      new Promise((_, reject) => {
        timer = setTimeout(reject, 2000);
      }),
    ]);
  } catch {
    doc.destroy();
    return;
  } finally {
    clearTimeout(timer);
  }
  return {
    pending: () => Array.from(edits.values()).sort((a, b) => a.clock - b.clock),
    add: (batch: Edit[]) =>
      doc.transact(() => {
        for (const e of batch) if (!edits.has(e.op)) edits.set(e.op, e);
      }),
    ack: (batch: Edit[]) =>
      doc.transact(() => {
        for (const e of batch) edits.delete(e.op);
      }),
    close: () => doc.destroy(),
  };
}
