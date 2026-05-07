// Entrypoint. Wires Fastify, registers routes, picks the capture queue
// backend based on env (memory when REDIS_URL is unset, BullMQ-on-Redis
// otherwise), and handles SIGTERM with a bounded graceful drain.
//
// Phase 3C-1 commit 2: the same CaptureQueue interface backs both
// implementations, so route code is impl-agnostic and the in-memory dev
// path stays observationally identical to Phase 3B.

import Fastify from "fastify";

import { closeBrowser } from "./browser";
import { runCapture } from "./capture";
import { type CaptureQueue, createCaptureQueue } from "./captureQueue";
import { loadEnv, type WorkerEnv } from "./env";
import { createR2 } from "./r2";
import { registerCapturesDelete } from "./routes/captures.delete";
import { registerCapturesGet } from "./routes/captures.get";
import { registerCapturesPost } from "./routes/captures.post";
import type { Job, JobError, JobResult } from "./types";

const SHUTDOWN_DRAIN_TIMEOUT_MS = 30_000;

async function main(): Promise<void> {
  const env = loadEnv();

  const app = Fastify({
    logger: {
      level: env.nodeEnv === "production" ? "info" : "debug",
    },
    bodyLimit: 64 * 1024,
    disableRequestLogging: false,
  });

  // Capture the raw body so HMAC verification can run against the bytes the
  // signer used. Default Fastify JSON parser strips the original buffer.
  app.addContentTypeParser(
    "application/json",
    { parseAs: "buffer" },
    (req, body, done) => {
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
      (req as typeof req & { rawBody: Buffer }).rawBody = buffer;
      if (buffer.length === 0) {
        done(null, null);
        return;
      }
      try {
        const parsed: unknown = JSON.parse(buffer.toString("utf8"));
        done(null, parsed);
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );

  // R2 client lifted to startup so the per-frame runCapture closure shares
  // one instance across all jobs. Phase 3B re-created it per request; that
  // wasted allocations and routed every request through the same env check.
  const r2State = createR2(env.r2);

  const captureQueue: CaptureQueue = createCaptureQueue({
    backend: env.redisUrl ? "redis" : "memory",
    concurrency: env.concurrency,
    maxQueue: env.maxQueue,
    maxBatchFrames: env.maxBatchFrames,
    jobAttempts: env.jobAttempts,
    runCapture: makeRunCapture(env, r2State),
    logger: {
      info: (data, msg) => app.log.info(data, msg),
      warn: (data, msg) => app.log.warn(data, msg),
    },
    ...(env.redisUrl ? { redisUrl: env.redisUrl } : {}),
    ...(r2State.configured
      ? {
          deleteFromR2: (key: string) =>
            r2State.client.deleteCapture(key),
        }
      : {}),
  });
  captureQueue.start();

  app.get("/health", async () => {
    const stats = captureQueue.stats();
    return { ok: true, jobs: stats.jobCount, backend: stats.backend };
  });

  registerCapturesPost(app, { env, captureQueue });
  registerCapturesGet(app, { env, captureQueue });
  registerCapturesDelete(app, { env, captureQueue });

  await app.listen({ host: "0.0.0.0", port: env.port });
  app.log.info(
    {
      port: env.port,
      concurrency: env.concurrency,
      maxQueue: env.maxQueue,
      maxBatchFrames: env.maxBatchFrames,
      jobAttempts: env.jobAttempts,
      backend: captureQueue.stats().backend,
    },
    "worker listening",
  );

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, "shutdown initiated");

    try {
      await app.close();
    } catch (err) {
      app.log.error({ err }, "fastify close error");
    }

    const drained = await captureQueue.drain(SHUTDOWN_DRAIN_TIMEOUT_MS);
    if (!drained) {
      app.log.warn(
        { timeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS },
        "queue drain timed out; forcing exit",
      );
    }

    await closeBrowser();
    await captureQueue.stop();

    process.exit(drained ? 0 : 1);
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
}

function makeRunCapture(
  env: WorkerEnv,
  r2State: ReturnType<typeof createR2>,
): (job: Job) => Promise<
  { ok: true; result: JobResult } | { ok: false; error: JobError }
> {
  return async (job) => {
    if (!r2State.configured) {
      // Defence in depth — the route already pre-flights this. If it slips
      // through (e.g. env mutated mid-run), fail the job cleanly rather than
      // throwing into the queue's task runner.
      return {
        ok: false,
        error: {
          code: "r2_not_configured",
          message: "R2 storage is not configured for this environment.",
        },
      };
    }
    return runCapture({
      jobId: job.id,
      deviceId: job.deviceId,
      shareState: job.input.shareState,
      format: job.input.format,
      navTimeoutMs: env.navTimeoutMs,
      totalTimeoutMs: env.totalTimeoutMs,
      r2: r2State.client,
    });
  };
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error("fatal startup error:", err);
  process.exit(1);
});
