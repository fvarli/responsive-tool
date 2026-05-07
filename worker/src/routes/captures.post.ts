// POST /v1/captures — validates auth + body, enqueues a capture job,
// returns 202 with a jobId. The job runs asynchronously; clients poll the
// GET endpoint until terminal.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { verifyRequest } from "../auth";
import { runCapture } from "../capture";
import type { WorkerEnv } from "../env";
import {
  createJob,
  markFailed,
  markRunning,
  markSucceeded,
} from "../jobs";
import type { EnqueueResult } from "../queue";
import { createR2 } from "../r2";
import { parseCaptureRequest } from "../shareStateValidator";
import type { Job } from "../types";
import { validateUrl } from "../urlValidationServer";

export type RegisterPostDeps = {
  env: WorkerEnv;
  enqueue: <T>(task: () => Promise<T>) => EnqueueResult<T>;
};

export function registerCapturesPost(
  app: FastifyInstance,
  deps: RegisterPostDeps,
): void {
  app.post(
    "/v1/captures",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const rawBody = readRawBody(req);

      const auth = verifyRequest({
        method: req.method,
        path: stripQuery(req.url),
        authorizationHeader: getHeader(req, "authorization"),
        timestampHeader: getHeader(req, "x-timestamp"),
        signatureHeader: getHeader(req, "x-signature"),
        rawBody,
        sharedSecret: deps.env.sharedSecret,
      });
      if (!auth.ok) {
        return reply.code(401).send({ error: auth.error });
      }

      let body: unknown;
      try {
        body = rawBody.length === 0 ? null : JSON.parse(rawBody.toString("utf8"));
      } catch {
        return reply
          .code(400)
          .send({ error: { code: "invalid_body", message: "Body is not valid JSON." } });
      }

      const parsed = parseCaptureRequest(body);
      if (!parsed.ok) {
        return reply.code(400).send({ error: parsed.error });
      }

      const url = parsed.value.shareState.u ?? "";
      const urlCheck = validateUrl(url, { allowPrivate: false });
      if (!urlCheck.ok) {
        return reply.code(400).send({
          error: { code: "invalid_url", message: urlCheck.error },
        });
      }
      // Replace user-supplied URL with the canonicalised form.
      parsed.value.shareState.u = urlCheck.url;

      const r2State = createR2(deps.env.r2);
      if (!r2State.configured) {
        return reply.code(503).send({
          error: {
            code: "r2_not_configured",
            message: "R2 storage is not configured for this environment.",
          },
        });
      }

      const job: Job = createJob({
        shareState: parsed.value.shareState,
        format: parsed.value.format,
      });

      const enqueueResult = deps.enqueue(async () => {
        markRunning(job.id);
        const outcome = await runCapture({
          jobId: job.id,
          shareState: parsed.value.shareState,
          format: parsed.value.format,
          navTimeoutMs: deps.env.navTimeoutMs,
          totalTimeoutMs: deps.env.totalTimeoutMs,
          r2: r2State.client,
        });
        if (outcome.ok) {
          markSucceeded(job.id, [outcome.result]);
        } else {
          markFailed(job.id, outcome.error);
        }
      });

      if (!enqueueResult.ok) {
        markFailed(job.id, {
          code: "queue_full",
          message: "Worker queue is at capacity.",
        });
        return reply.code(503).send({
          error: {
            code: "queue_full",
            message: "Worker queue is at capacity. Try again shortly.",
          },
        });
      }

      // Detach: enqueue returned a promise we deliberately do not await.
      enqueueResult.result.catch(() => {
        // Errors are already captured into the job record.
      });

      return reply.code(202).send({ jobId: job.id });
    },
  );
}

function readRawBody(req: FastifyRequest): Buffer {
  const raw = (req as FastifyRequest & { rawBody?: Buffer | string }).rawBody;
  if (Buffer.isBuffer(raw)) return raw;
  if (typeof raw === "string") return Buffer.from(raw, "utf8");
  if (req.body === undefined || req.body === null) return Buffer.alloc(0);
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");
  return Buffer.from(JSON.stringify(req.body), "utf8");
}

function getHeader(req: FastifyRequest, name: string): string | undefined {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}

function stripQuery(url: string): string {
  const idx = url.indexOf("?");
  return idx === -1 ? url : url.slice(0, idx);
}
