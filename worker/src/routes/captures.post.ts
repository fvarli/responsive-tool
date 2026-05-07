// POST /v1/captures — validates auth + body, enqueues a capture job,
// returns 202 with a jobId. The job runs asynchronously; clients poll the
// GET endpoint until terminal.
//
// Phase 3C-1 commit 1 swaps the direct queue/jobs imports for the
// CaptureQueue interface. Behaviour is identical to Phase 3B.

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

      const result = deps.captureQueue.enqueueCapture({
        shareState: parsed.value.shareState,
        format: parsed.value.format,
      });
      if (!result.ok) {
        return reply.code(503).send({ error: result.error });
      }

      return reply.code(202).send({ jobId: result.job.id });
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
