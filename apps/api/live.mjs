import { Server } from "@hocuspocus/server";
import { Redis } from "@hocuspocus/extension-redis";
import Client from "ioredis";
import { handle } from "../../src/core.js";

export async function startLive(DB, origin) {
  if (!origin) throw Error("Set PUBLIC_ORIGIN for websocket authentication");
  const redis = process.env.REDIS_URL;
  const server = new Server(
    {
      address: process.env.HOST || "127.0.0.1",
      port: Number(process.env.LIVE_PORT),
      quiet: true,
      stopOnSignals: false,
      extensions: redis
        ? [new Redis({ createClient: () => new Client(redis) })]
        : [],
      async onAuthenticate({
        documentName,
        requestHeaders,
        token,
        connectionConfig,
      }) {
        if (
          requestHeaders.origin !== origin ||
          !/^[a-zA-Z0-9-]{1,120}$/.test(documentName)
        )
          throw Error("Invalid subscription");
        const req = new Request(origin + "/api/boards/" + documentName, {
          headers: {
            authorization: "Bearer " + token,
            cookie: requestHeaders.cookie || "",
          },
        });
        if (!(await handle(req, { DB }, {})).ok) throw Error("Access denied");
        connectionConfig.readOnly = true;
      },
    },
    { maxPayload: 65536 },
  );
  await server.listen();
  // Only version notifications are shared. Each subscriber must authorize its own delta read.
  const append = DB.append.bind(DB);
  async function notify(board) {
    const doc = server.hocuspocus.documents.get(board);
    if (doc) doc.getMap("versions").set("head", crypto.randomUUID());
    else if (redis) {
      // Edits can arrive on a replica without attached sockets.
      const link = await server.hocuspocus.openDirectConnection(board);
      try {
        await link.transact((doc) =>
          doc.getMap("versions").set("head", crypto.randomUUID()),
        );
      } finally {
        await link.disconnect();
      }
    }
  }
  DB.append = async (board, actor, ops) => {
    await append(board, actor, ops);
    void notify(board).catch(() =>
      console.warn("Live delivery unavailable. Clients will poll."),
    );
  };
  return server;
}
