import { AsyncLocalStorage } from "node:async_hooks";

type WaitUntil = (task: Promise<unknown>) => void;
const requestBackground = new AsyncLocalStorage<WaitUntil>();

export function withRequestBackground<T>(schedule: WaitUntil | undefined, handler: () => T): T {
  return schedule ? requestBackground.run(schedule, handler) : handler();
}

/** Use the worker lifetime when available. Other runtimes execute the task inline. */
export async function runRequestBackground(work: () => Promise<unknown>) {
  const task = work();
  const schedule = requestBackground.getStore();
  if (schedule) schedule(task);
  else await task;
}
