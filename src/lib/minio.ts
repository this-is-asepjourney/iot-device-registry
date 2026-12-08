import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';

const minioHost = process.env.MINIO_HOST || process.env.POSTGRES_HOST || 'localhost';
const minioPort = process.env.MINIO_PORT || '9000';
const minioUseSsl = process.env.MINIO_USE_SSL === 'true';
const minioEndpoint =
  process.env.MINIO_ENDPOINT ||
  `${minioUseSsl ? 'https' : 'http'}://${minioHost}:${minioPort}`;

const accessKeyId = process.env.MINIO_ROOT_USER || '';
const secretAccessKey = process.env.MINIO_ROOT_PASSWORD || '';
export const MINIO_BUCKET = process.env.MINIO_BUCKET || 'iot-registry-attachments';

export const isMinioConfigured = Boolean(accessKeyId && secretAccessKey);

const globalForS3 = globalThis as unknown as {
  __iotMinioClient?: S3Client;
  __iotMinioBucketReady?: boolean;
};

export function getMinioClient(): S3Client {
  if (!isMinioConfigured) {
    throw new Error('Konfigurasi MinIO (MINIO_ROOT_USER / MINIO_ROOT_PASSWORD) belum diset di .env.local.');
  }

  if (!globalForS3.__iotMinioClient) {
    globalForS3.__iotMinioClient = new S3Client({
      endpoint: minioEndpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return globalForS3.__iotMinioClient;
}

export async function ensureMinioBucket(): Promise<void> {
  if (globalForS3.__iotMinioBucketReady) return;
  const client = getMinioClient();
  try {
    await client.send(new HeadBucketCommand({ Bucket: MINIO_BUCKET }));
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: MINIO_BUCKET }));
  }
  globalForS3.__iotMinioBucketReady = true;
}

export async function uploadToMinio(
  objectKey: string,
  body: Buffer,
  contentType: string
): Promise<void> {
  await ensureMinioBucket();
  const client = getMinioClient();
  await client.send(
    new PutObjectCommand({
      Bucket: MINIO_BUCKET,
      Key: objectKey,
      Body: body,
      ContentType: contentType,
    })
  );
}

export async function getFromMinio(objectKey: string): Promise<{
  bytes: Uint8Array;
  contentType?: string;
}> {
  const client = getMinioClient();
  const res = await client.send(
    new GetObjectCommand({
      Bucket: MINIO_BUCKET,
      Key: objectKey,
    })
  );
  if (!res.Body) {
    throw new Error('File tidak ditemukan di MinIO.');
  }
  const bytes = await res.Body.transformToByteArray();
  return {
    bytes,
    contentType: res.ContentType,
  };
}

export async function deleteFromMinio(objectKey: string): Promise<void> {
  const client = getMinioClient();
  await client.send(
    new DeleteObjectCommand({
      Bucket: MINIO_BUCKET,
      Key: objectKey,
    })
  );
}
