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
}
