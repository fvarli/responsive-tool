// DELETE /v1/captures/:id — best-effort batch cancel. Accepts a `batchId`
// (new) or a child `jobId` (legacy single-frame DELETE path); both resolve
// to the parent batch and cancel it. Always returns 204 when authorised.
//
// Phase 3C-1 commit 2: queued frames are flipped to `cancelled` immediately
// so the next GET reflects the new state; running frames may complete their
// current screenshot. Already-uploaded PNGs get a best-effort `DeleteObject`
// at the worker; the R2 1h lifecycle rule is the safety net for anything
// missed. Documented honestly in PHASE_3C_NOTES.md.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { verifyRequest } from "../auth";
import type { CaptureQueue } from "../captureQueue";
import type { WorkerEnv } from "../env";

export type RegisterDeleteDeps = {
  env: WorkerEnv;
  captureQueue: CaptureQueue;
};

type Params = { id: string };

export function registerCapturesDelete(
  app: FastifyInstance,
  deps: RegisterDeleteDeps,
): void {
  app.delete<{ Params: Params }>(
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

      await deps.captureQueue.cancelBatchByAnyId(req.params.id);
      return reply.code(204).send();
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
