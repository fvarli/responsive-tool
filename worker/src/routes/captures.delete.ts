// DELETE /v1/captures/:id — best-effort cancel. Returns 204 always when
// authorised; the gateway proxies the same semantics. Wire-only for Phase
// 3B (no UI affordance). Phase 3C may surface a Cancel button.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { verifyRequest } from "../auth";
import type { WorkerEnv } from "../env";
import { markCancelled } from "../jobs";

export type RegisterDeleteDeps = {
  env: WorkerEnv;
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

      markCancelled(req.params.id);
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
