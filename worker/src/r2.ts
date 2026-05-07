// Cloudflare R2 upload + signed URL generation. Uses the AWS S3 client
// pointed at R2's S3-compatible endpoint. An optional public-host override
// rewrites the signed URL onto a CDN domain after presigning.

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import type { WorkerR2Env } from "./env";

export const SIGNED_URL_TTL_SECONDS = 60 * 60;

export type R2Client = {
  upload(key: string, body: Buffer, contentType: string): Promise<void>;
  signUrl(key: string): Promise<string>;
  /** Best-effort delete used by Phase 3C-1 batch cancel. Errors are swallowed by callers. */
  deleteCapture(key: string): Promise<void>;
};

export type R2NotConfigured = { configured: false };
export type R2Configured = { configured: true; client: R2Client };

export function createR2(
  env: WorkerR2Env | null,
): R2NotConfigured | R2Configured {
  if (env === null) return { configured: false };

  const endpoint = `https://${env.accountId}.r2.cloudflarestorage.com`;
  const s3 = new S3Client({
    region: "auto",
    endpoint,
    credentials: {
      accessKeyId: env.accessKeyId,
      secretAccessKey: env.secretAccessKey,
    },
    forcePathStyle: false,
  });

  const client: R2Client = {
    async upload(key, body, contentType): Promise<void> {
      await s3.send(
        new PutObjectCommand({
          Bucket: env.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },
    async signUrl(key): Promise<string> {
      const command = new GetObjectCommand({
        Bucket: env.bucket,
        Key: key,
      });
      const signed = await getSignedUrl(s3, command, {
        expiresIn: SIGNED_URL_TTL_SECONDS,
      });
      if (env.publicHost) {
        const original = new URL(signed);
        const override = new URL(env.publicHost);
        original.protocol = override.protocol;
        original.host = override.host;
        return original.toString();
      }
      return signed;
    },
    async deleteCapture(key): Promise<void> {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: env.bucket,
          Key: key,
        }),
      );
    },
  };

  return { configured: true, client };
}

// Stable key layout: captures/<jobId>/<deviceId>.png
export function captureKey(jobId: string, deviceId: string): string {
  return `captures/${jobId}/${encodeURIComponent(deviceId)}.png`;
}
