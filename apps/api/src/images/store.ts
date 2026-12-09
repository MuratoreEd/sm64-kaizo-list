// Where uploaded image files live. The database only keeps each file's key; these stores hold the bytes.
//   Worker:            the R2 bucket bound as IMAGES (wrangler.toml)
//   Node with R2_* env: the same R2 bucket over its S3-compatible API (the Docker/Koyeb fallback)
//   Node otherwise:     a local folder (./uploads), for local development
import { AwsClient } from "aws4fetch";

export interface StoredImage {
  body: ReadableStream | ArrayBuffer;
  contentType: string;
}

export interface ImageStore {
  put(key: string, body: ArrayBuffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredImage | null>;
}

/** The parts of Cloudflare's R2Bucket this uses. */
export interface R2BucketLike {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
  /** Used by the admin usage page to add up what's stored. */
  list?(options?: { cursor?: string; limit?: number }): Promise<{ objects: { size: number }[]; truncated: boolean; cursor?: string }>;
}

export function r2Store(bucket: R2BucketLike): ImageStore {
  return {
    async put(key, body, contentType) {
      await bucket.put(key, body, { httpMetadata: { contentType } });
    },
    async get(key) {
      const obj = await bucket.get(key);
      return obj ? { body: obj.body, contentType: obj.httpMetadata?.contentType ?? "application/octet-stream" } : null;
    },
  };
}

export interface S3Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

/** R2 over its S3-compatible API, for runtimes without the Worker binding. */
export function s3Store(cfg: S3Config): ImageStore {
  const aws = new AwsClient({ accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, service: "s3", region: "auto" });
  const base = `https://${cfg.accountId}.r2.cloudflarestorage.com/${cfg.bucket}`;
  const at = (key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return {
    async put(key, body, contentType) {
      const res = await aws.fetch(at(key), { method: "PUT", body, headers: { "Content-Type": contentType } });
      if (!res.ok) throw new Error(`R2 upload failed: ${res.status} ${await res.text()}`);
    },
    async get(key) {
      const res = await aws.fetch(at(key));
      if (res.status === 404) return null;
      if (!res.ok || !res.body) throw new Error(`R2 read failed: ${res.status}`);
      return { body: res.body, contentType: res.headers.get("Content-Type") ?? "application/octet-stream" };
    },
  };
}

/** Used when no store is configured (e.g. a Worker deployed without the IMAGES binding). */
export const missingStore: ImageStore = {
  async put() {
    throw new Error("Image storage isn't set up: bind an R2 bucket as IMAGES (see docs/DEPLOYING.md)");
  },
  async get() {
    return null;
  },
};
