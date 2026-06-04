import type { IStorageService } from "../interfaces/IStorageService";
import {
  uploadToStorage,
  getPresignedUrl,
  deleteFromStorage,
} from "./s3";

export class S3StorageService implements IStorageService {
  upload(userId: string, file: Buffer, mimeType: string, bucket: string): Promise<string> {
    return uploadToStorage(userId, file, mimeType, bucket as any);
  }

  getPresignedUrl(key: string, bucket: string, expiresInSeconds?: number): Promise<string> {
    return getPresignedUrl(key, bucket as any, expiresInSeconds);
  }

  delete(key: string, bucket: string): Promise<void> {
    return deleteFromStorage(key, bucket as any);
  }

  async addImageURL<T extends { image_key: string | null }>(
    model: T,
    bucket: string,
  ): Promise<Omit<T, "image_key"> & { image_url: string | null }> {
    const { image_key, ...rest } = model;
    return {
      ...(rest as Omit<T, "image_key">),
      image_url: image_key ? await this.getPresignedUrl(image_key, bucket) : null,
    };
  }
}
