// Entrypoint. Wires Fastify, registers routes, picks the capture queue
// backend, and handles SIGTERM with a bounded graceful drain.
//
// The CaptureQueue interface (Phase 3C-1) hides the queue + job-store
// implementation from the routes. Commit 1 only ships the in-memory backend
// and behaves identically to Phase 3B.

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

  const captureQueue: CaptureQueue = createCaptureQueue({
    backend: "memory",
    concurrency: env.concurrency,
    maxQueue: env.maxQueue,
    runCapture: makeRunCapture(env),
    logger: {
      info: (data, msg) => app.log.info(data, msg),
    },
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
): (job: Job) => Promise<
  { ok: true; result: JobResult } | { ok: false; error: JobError }
> {
  return async (job) => {
    const r2State = createR2(env.r2);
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
