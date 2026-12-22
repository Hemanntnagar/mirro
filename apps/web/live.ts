import { HocuspocusProvider } from "@hocuspocus/provider";
import { Doc } from "yjs";
export function subscribe(board: string, token: string, pull: () => void) {
  const doc = new Doc();
  const versions = doc.getMap("versions");
  const update = () => {
    document.documentElement.dataset.revision = String(versions.get("head"));
    pull();
  };
  versions.observe(update);
  const provider = new HocuspocusProvider({
    url:
      (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/api/live",
    name: board,
    token,
    document: doc,
    onSynced() {
      document.documentElement.dataset.live = "connected";
      pull();
    },
    onDisconnect() {
      delete document.documentElement.dataset.live;
    },
  });
  return () => {
    delete document.documentElement.dataset.live;
    versions.unobserve(update);
    provider.destroy();
    doc.destroy();
  };
}
