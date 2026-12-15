import { ensureNeonEnvLoaded } from "./env.server";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const NEON_UPLOADS_BUCKET = "uploads";

let s3Client: S3Client | undefined;

export function getNeonS3Client(): S3Client {
  ensureNeonEnvLoaded();
  if (!s3Client) {
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    const endpoint = process.env.AWS_ENDPOINT_URL_S3;
    const region = process.env.AWS_REGION || "us-east-2";

    if (!accessKeyId || !secretAccessKey || !endpoint) {
      throw new Error("Missing Neon Object Storage AWS_* environment variables.");
    }

    s3Client = new S3Client({
      region,
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }
  return s3Client;
}

export async function uploadNeonObject(params: {
  key: string;
  body: Uint8Array | Buffer | string;
  contentType: string;
  bucket?: string;
}): Promise<{ bucket: string; key: string; etag?: string }> {
  const bucket = params.bucket ?? NEON_UPLOADS_BUCKET;
  const res = await getNeonS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    }),
  );
  return { bucket, key: params.key, etag: res.ETag };
}

export async function getNeonSignedDownloadUrl(
  key: string,
  expiresInSeconds = 900,
  bucket = NEON_UPLOADS_BUCKET,
): Promise<string> {
  return getSignedUrl(
    getNeonS3Client(),
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { expiresIn: expiresInSeconds },
  );
}

export async function getNeonObjectBytes(
  key: string,
  bucket = NEON_UPLOADS_BUCKET,
): Promise<Uint8Array | null> {
  const res = await getNeonS3Client().send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  if (!res.Body) return null;
  return res.Body.transformToByteArray();
}

export async function listNeonObjects(prefix: string, bucket = NEON_UPLOADS_BUCKET) {
  const res = await getNeonS3Client().send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      MaxKeys: 50,
    }),
  );
  return (res.Contents ?? []).map((item) => ({
    key: item.Key ?? "",
    size: item.Size ?? 0,
    lastModified: item.LastModified?.toISOString() ?? null,
  }));
}

export async function deleteNeonObject(key: string, bucket = NEON_UPLOADS_BUCKET): Promise<void> {
  await getNeonS3Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
