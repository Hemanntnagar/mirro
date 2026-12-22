import { Queue, QueueEvents, Worker } from "bullmq";
import Redis from "ioredis";
import { generation } from "@mirro/contracts";
import { facilitate } from "../../src/ai.js";
const name = "mirro-generation";
function connect() {
  if (!process.env.REDIS_URL) throw Error("REDIS_URL required");
  return new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
}
export async function producer() {
  const connection = connect();
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
  await events.waitUntilReady();
  return async (_, ...args) => {
    const job = await queue.add("generate", generation.parse(args), {
      removeOnComplete: { age: 120, count: 200 },
      removeOnFail: { age: 120, count: 200 },
    });
    // A small job can finish before waitUntilFinished attaches its listener.
    try {
      return await job.waitUntilFinished(events, 60000);
    } finally {
      await job.remove().catch(() => {});
    }
  };
}
export function consume() {
  const connection = connect();
  const worker = new Worker(
    name,
    async (job) => facilitate(process.env, ...generation.parse(job.data)),
    { connection, concurrency: 2 },
  );
  process.once("SIGTERM", async () => {
    await worker.close();
    await connection.quit();
  });
}
