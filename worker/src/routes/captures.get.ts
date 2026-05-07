// GET /v1/captures/:id — returns the job record. 404 for unknown or purged.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { verifyRequest } from "../auth";
import type { WorkerEnv } from "../env";
import { getJob } from "../jobs";

export type RegisterGetDeps = {
  env: WorkerEnv;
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

      const job = getJob(req.params.id);
      if (!job) {
        return reply.code(404).send({
          error: { code: "not_found", message: "Job not found or expired." },
        });
      }

      return reply.code(200).send({
        id: job.id,
        status: job.status,
        createdAt: job.createdAt,
        startedAt: job.startedAt ?? null,
        finishedAt: job.finishedAt ?? null,
        results: job.results ?? null,
        error: job.error ?? null,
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
