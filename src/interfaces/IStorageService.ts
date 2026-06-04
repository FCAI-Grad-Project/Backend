export interface IStorageService {
  upload(
    userId: string,
    file: Buffer,
    mimeType: string,
    bucket: string,
  ): Promise<string>;
  getPresignedUrl(
    key: string,
    bucket: string,
    expiresInSeconds?: number,
  ): Promise<string>;
  delete(key: string, bucket: string): Promise<void>;
  addImageURL<T extends { image_key: string | null }>(
    model: T,
    bucket: string,
  ): Promise<Omit<T, "image_key"> & { image_url: string | null }>;
}
