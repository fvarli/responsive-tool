// GET /v1/captures/:id — returns batch state. The `:id` may be a `batchId`
// (the new path) OR a child `jobId` (the legacy path the existing frontend
// `captureClient.ts` uses against single-frame captures). When called by
// jobId, the response also exposes top-level `results` / `error` mirroring
// `frames[0]` so the existing `pollCapture()` parser keeps working byte-for-
// byte; aggregated `status` is downgraded to the per-frame status in that
// case so the legacy terminal check (succeeded|failed|cancelled) still
// fires.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { verifyRequest } from "../auth";
import type { BatchView, CaptureQueue } from "../captureQueue";
import type { WorkerEnv } from "../env";

export type RegisterGetDeps = {
  env: WorkerEnv;
  captureQueue: CaptureQueue;
};

type Params = { id: string };

export function registerCapturesGet(
  app: FastifyInstance,
  deps: RegisterGetDeps,
): void {
  app.get<{ Params: Params }>(
    "/v1/captures/:id",
    async (
      req: FastifyRequest<{ Params: Params }>,
      reply: FastifyReply,
    ) => {
      const auth = verifyRequest({
        method: req.method,
        path: stripQuery(req.url),
        authorizationHeader: header(req, "authorization"),
        timestampHeader: header(req, "x-timestamp"),
        signatureHeader: header(req, "x-signature"),
        rawBody: Buffer.alloc(0),
        sharedSecret: deps.env.sharedSecret,
      });
      if (!auth.ok) {
        return reply.code(401).send({ error: auth.error });
      }

      const id = req.params.id;
      let batch: BatchView | null = await deps.captureQueue.getBatch(id);
      let calledByJobId = false;
      if (!batch) {
        batch = await deps.captureQueue.getBatchByJobId(id);
        calledByJobId = batch !== null;
      }
      if (!batch) {
        return reply.code(404).send({
          error: { code: "not_found", message: "Job not found or expired." },
        });
      }

      if (calledByJobId) {
        // Legacy single-frame compat path: the client called by child jobId
        // and expects the per-frame view (status + results[0] + error) at
        // the top level. Surface the child verbatim and downgrade
        // aggregated `status` to that frame's status so existing terminal
        // checks behave identically.
        const child = batch.frames.find((f) => f.jobId === id);
        if (!child) {
          return reply.code(404).send({
            error: { code: "not_found", message: "Job not found in batch." },
          });
        }
        return reply.code(200).send({
          id: child.jobId,
          status: child.status,
          createdAt: batch.createdAt,
          startedAt: child.startedAt,
          finishedAt: child.finishedAt,
          results: child.result ? [child.result] : null,
          error: child.error ?? null,
          // Also include the full batch shape so a 3C-2 client can read it
          // even on a legacy lookup.
          batchId: batch.id,
          frames: batch.frames,
        });
      }

      // New batch lookup path. Also expose the legacy `results` / `error`
      // mirror for batches whose frames.length === 1 (a single-frame batch
      // whose batchId was used to GET — uncommon today, but documented as
      // valid in the strict-compat contract).
      const single = batch.frames.length === 1 ? batch.frames[0] : null;
      return reply.code(200).send({
        id: batch.id,
        status: batch.status,
        createdAt: batch.createdAt,
        startedAt: batch.startedAt,
        finishedAt: batch.finishedAt,
        batchId: batch.id,
        frames: batch.frames,
        results: single?.result ? [single.result] : null,
        error: single?.error ?? null,
      });
    },
  );
}

function header(req: FastifyRequest, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function stripQuery(url: string): string {
  const idx = url.indexOf("?");
  return idx === -1 ? url : url.slice(0, idx);
}
