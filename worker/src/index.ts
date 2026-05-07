// Entrypoint. Wires Fastify, registers routes, schedules the TTL sweeper,
// and handles SIGTERM with a bounded graceful drain.

import Fastify from "fastify";

import { closeBrowser } from "./browser";
import { loadEnv } from "./env";
import { jobCount, sweepExpiredJobs, SWEEP_INTERVAL_MS } from "./jobs";
import { createQueue } from "./queue";
import { registerCapturesDelete } from "./routes/captures.delete";
import { registerCapturesGet } from "./routes/captures.get";
import { registerCapturesPost } from "./routes/captures.post";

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

  app.get("/health", async () => ({
    ok: true,
    jobs: jobCount(),
  }));

  const queue = createQueue({
    concurrency: env.concurrency,
    maxQueue: env.maxQueue,
  });

  registerCapturesPost(app, { env, enqueue: queue.enqueue });
  registerCapturesGet(app, { env });
  registerCapturesDelete(app, { env });

  const sweepHandle = setInterval(() => {
    const purged = sweepExpiredJobs();
    if (purged > 0) {
      app.log.info({ purged }, "swept expired jobs");
    }
  }, SWEEP_INTERVAL_MS);
  // Don't keep the process alive solely for the sweeper.
  sweepHandle.unref();

  await app.listen({ host: "0.0.0.0", port: env.port });
  app.log.info(
    { port: env.port, concurrency: env.concurrency, maxQueue: env.maxQueue },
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

    const drained = await queue.drain(SHUTDOWN_DRAIN_TIMEOUT_MS);
    if (!drained) {
      app.log.warn(
        { timeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS },
        "queue drain timed out; forcing exit",
      );
    }

    await closeBrowser();
    clearInterval(sweepHandle);

    process.exit(drained ? 0 : 1);
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error("fatal startup error:", err);
  process.exit(1);
});
