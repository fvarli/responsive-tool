// POST /v1/captures — validates auth + body, enqueues a capture batch,
// returns 202 with `{ batchId, frames, jobId? }`. The `jobId` field is the
// strict-backward-compat alias for single-frame requests so the existing
// frontend `captureClient.ts` parser keeps working unchanged in 3C-1.
//
// Phase 3C-1 commit 2: shareState.d may contain 1..N device IDs (the worker
// rejects with `too_many_frames` above CAPTURE_BATCH_MAX_FRAMES); each
// device becomes one BullMQ child job under the batch's batchId.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { verifyRequest } from "../auth";
import type { CaptureQueue } from "../captureQueue";
import type { WorkerEnv } from "../env";
import { createR2 } from "../r2";
import { parseCaptureRequest } from "../shareStateValidator";
import { validateUrl } from "../urlValidationServer";

export type RegisterPostDeps = {
  env: WorkerEnv;
  captureQueue: CaptureQueue;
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

      const parsed = parseCaptureRequest(body, {
        maxBatchFrames: deps.env.maxBatchFrames,
      });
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

      const result = await deps.captureQueue.enqueueBatch({
        shareState: parsed.value.shareState,
        format: parsed.value.format,
      });
      if (!result.ok) {
        const status = result.error.code === "too_many_frames" ? 400 : 503;
        return reply.code(status).send({ error: result.error });
      }

      // Strict-backward-compat alias: single-frame batches expose top-level
      // `jobId` so the existing frontend client (which reads `json.jobId`)
      // keeps working unchanged. Multi-frame batches omit it; only `batchId`
      // and `frames[]` are surfaced.
      const response: {
        batchId: string;
        frames: Array<{ deviceId: string; jobId: string }>;
        jobId?: string;
      } = {
        batchId: result.batchId,
        frames: result.frames,
      };
      if (result.frames.length === 1) {
        const first = result.frames[0];
        if (first) response.jobId = first.jobId;
      }

      return reply.code(202).send(response);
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
