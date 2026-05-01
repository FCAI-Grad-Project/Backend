import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { env } from "../config/env";
import { v4 as uuidv4 } from "uuid";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const s3 = new S3Client({
  endpoint: env.object_storage.endpoint,
  region: "us-east-1",
  credentials: {
    accessKeyId: env.object_storage.access_key,
    secretAccessKey: env.object_storage.secret_key,
  },
  forcePathStyle: true, // required for MinIO
});

export const USER_BUCKET = env.object_storage.user_bucket;
export const MEAL_BUCKET = env.object_storage.meal_bucket;
export const LOG_BUCKET = env.object_storage.log_bucket;

export type Bucket =
  | typeof USER_BUCKET
  | typeof MEAL_BUCKET
  | typeof LOG_BUCKET;

export async function uploadToStorage(
  userId: string,
  file: Buffer,
  mimeType: string,
  bucket: Bucket,
): Promise<string> {
  const key = `photos/${userId}/${uuidv4()}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: file,
      ContentType: mimeType,
    }),
  );

  return key;
}

async function ensureBucketExists(bucketName: string) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucketName }));
  } catch (err: any) {
    if (err.$metadata?.httpStatusCode === 404) {
      await s3.send(new CreateBucketCommand({ Bucket: bucketName }));
      console.log(`Bucket "${bucketName}" created`);
    } else {
      throw err;
    }
  }
}

export const init_object_storage = async () => {
  await ensureBucketExists(USER_BUCKET);
  await ensureBucketExists(MEAL_BUCKET);
  await ensureBucketExists(LOG_BUCKET);
  console.log("Object storage ready");
};

export async function getPresignedUrl(
  key: string,
  bucket: Bucket,
  expiresInSeconds = 3600,
): Promise<string> {
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(s3, command, { expiresIn: expiresInSeconds });
}

export async function deleteFromStorage(
  key: string,
  bucket: Bucket,
): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function addImageURL(model: any, bucket: Bucket) {
  const { image_key, ...rest } = model;
  return {
    ...rest,
    image_url: image_key ? await getPresignedUrl(image_key, bucket) : null,
  };
}
