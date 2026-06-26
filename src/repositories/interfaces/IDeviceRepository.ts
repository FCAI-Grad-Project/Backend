export interface IDeviceRepository {
  upsertToken(user_id: string, token: string, platform: string): Promise<void>;
  deleteToken(user_id: string, token: string): Promise<void>;
  getTokensByUserId(user_id: string): Promise<string[]>;
  deleteTokensForUser(user_id: string, tokens: string[]): Promise<void>;
}
