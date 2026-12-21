import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { facilitate } from "../src/ai.js";
if (!isMainThread)
  parentPort.postMessage(await facilitate(process.env, ...workerData));
export function dispatch(_, ...args) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: args });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code) reject(new Error("Worker stopped"));
    });
  });
}
