import { Doc, applyUpdate } from "yjs";
import { operation } from "@mirro/contracts";

type Edit = ReturnType<typeof operation.parse>;
type ObjectState = {
  id: string;
  _stamps?: Record<string, string>;
  [field: string]: unknown;
};

// Keep all concurrent operations in a Yjs map. Materialize each field using
// the original stamp ordering, including tombstones and snapshot watermarks.
export function replica() {
  let doc = new Doc();
  function reset() {
    doc.destroy();
    doc = new Doc();
  }
  return {
    reset,
    apply(encoded: string, objects: Map<string, ObjectState>) {
      const edits = doc.getMap<Edit>("edits");
      const changed = new Set<string>();
      const record = (event: { keysChanged: Set<string> }) =>
        event.keysChanged.forEach((key) => changed.add(key));
      edits.observe(record);
      try {
        applyUpdate(
          doc,
          Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
        );
      } catch (error) {
        reset();
        throw error;
      } finally {
        edits.unobserve(record);
      }
      let clock = 0;
      for (const key of changed) {
        const edit = edits.get(key)!;
        clock = Math.max(clock, Number(edit.stamp.split(":")[0]));
        const item: ObjectState = objects.get(edit.id) ?? { id: edit.id };
        const stamps = (item._stamps ??= {});
        for (const [field, value] of Object.entries(edit.patch)) {
          if (!stamps[field] || edit.stamp > stamps[field]) {
            item[field] = value;
            stamps[field] = edit.stamp;
          }
        }
        objects.set(edit.id, item);
      }
      // Acknowledged fields retain their stamps after dropping the operation log.
      if (edits.size >= 3000) reset();
      return clock;
    },
  };
}
