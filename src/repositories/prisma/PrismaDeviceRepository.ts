import type { PrismaClient } from "@prisma/client";
import type { IDeviceRepository } from "../interfaces/IDeviceRepository";

export class PrismaDeviceRepository implements IDeviceRepository {
  constructor(private db: PrismaClient) {}

  async upsertToken(
    user_id: string,
    token: string,
    platform: string,
  ): Promise<void> {
    await this.db.deviceToken.upsert({
      where: { token },
      update: { user_id, platform },
      create: { user_id, token, platform },
    });
  }

  async deleteToken(user_id: string, token: string): Promise<void> {
    await this.db.deviceToken.deleteMany({ where: { token, user_id } });
  }

  async getTokensByUserId(user_id: string): Promise<string[]> {
    const rows = await this.db.deviceToken.findMany({
      where: { user_id },
      select: { token: true },
    });
    return rows.map((r) => r.token);
  }

  async deleteTokensForUser(user_id: string, tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.db.deviceToken.deleteMany({
      where: { user_id, token: { in: tokens } },
    });
  }
}
