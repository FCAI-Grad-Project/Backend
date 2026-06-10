export interface IDeviceRepository {
  upsertToken(user_id: string, token: string, platform: string): Promise<void>;
  deleteToken(user_id: string, token: string): Promise<void>;
}
