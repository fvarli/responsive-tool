// Bounded-concurrency in-memory queue. Replaces nothing fancy: a counter
// for in-flight tasks and a FIFO array of pending tasks. enqueue rejects
// with `queue_full` when capacity is exceeded.

export type QueueOptions = {
  concurrency: number;
  maxQueue: number;
};

export type QueueStats = {
  inFlight: number;
  pending: number;
  capacity: number;
};

export type EnqueueResult<T> =
  | { ok: true; result: Promise<T> }
  | { ok: false; error: "queue_full" };

type Pending = {
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

export function createQueue(options: QueueOptions): {
  enqueue: <T>(task: () => Promise<T>) => EnqueueResult<T>;
  stats: () => QueueStats;
  drain: (timeoutMs: number) => Promise<boolean>;
} {
  let inFlight = 0;
  const pending: Pending[] = [];

  function pump(): void {
    while (inFlight < options.concurrency && pending.length > 0) {
      const next = pending.shift();
      if (!next) break;
      inFlight += 1;
      next
        .task()
        .then((value) => next.resolve(value))
        .catch((reason: unknown) => next.reject(reason))
        .finally(() => {
          inFlight -= 1;
          pump();
        });
    }
  }

  return {
    enqueue<T>(task: () => Promise<T>): EnqueueResult<T> {
      if (inFlight >= options.concurrency && pending.length >= options.maxQueue) {
        return { ok: false, error: "queue_full" };
      }
      const result = new Promise<T>((resolve, reject) => {
        pending.push({
          task: task as () => Promise<unknown>,
          resolve: resolve as (v: unknown) => void,
          reject,
        });
      });
      pump();
      return { ok: true, result };
    },
    stats(): QueueStats {
      return {
        inFlight,
        pending: pending.length,
        capacity: options.concurrency + options.maxQueue,
      };
    },
    async drain(timeoutMs: number): Promise<boolean> {
      const start = Date.now();
      while (inFlight > 0 || pending.length > 0) {
        if (Date.now() - start > timeoutMs) return false;
        await new Promise((r) => setTimeout(r, 100));
      }
      return true;
    },
  };
}
