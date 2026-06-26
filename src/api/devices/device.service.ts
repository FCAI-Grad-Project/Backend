import type { IDeviceRepository } from "../../repositories/interfaces/IDeviceRepository";
import type { INotificationService } from "../../interfaces/INotificationService";
import type { IEmailSender } from "../../interfaces/IEmailSender";
import { BadRequestError } from "../../errors/app.error";

export class DeviceService {
  constructor(
    private repo: IDeviceRepository,
    private notifications: INotificationService,
    private sendEmail: IEmailSender,
  ) {}

  async registerToken(user_id: string, token: string, platform: string): Promise<void> {
    if (!token || !platform) {
      throw new BadRequestError("token and platform are required");
    }
    if (platform !== "android" && platform !== "ios" && platform !== "web") {
      throw new BadRequestError("platform must be 'android' or 'ios' or web");
    }
    await this.repo.upsertToken(user_id, token, platform);
  }

  async sendDebugNotification(
    user_id: string,
    title: string,
    body: string,
    data?: Record<string, string>,
  ): Promise<void> {
    await this.notifications.send_notification(user_id, title, body, data ?? {});
  }

  async sendDebugEmail(to: string): Promise<void> {
    await this.sendEmail({ to, subject: "Hello", text: "Hi! there, this is an email test" });
  }

  async removeToken(user_id: string, token: string): Promise<void> {
    if (!token) throw new BadRequestError("token is required");
    await this.repo.deleteToken(user_id, token);
  }

  async getUserTokens(user_id: string): Promise<string[]> {
    if (!user_id) throw new BadRequestError("user_id is required");
    return this.repo.getTokensByUserId(user_id);
  }

  async removeStaleTokens(user_id: string, tokens: string[]): Promise<void> {
    if (!user_id) throw new BadRequestError("user_id is required");
    if (!Array.isArray(tokens) || tokens.length === 0) {
      throw new BadRequestError("tokens must be a non-empty array");
    }
    if (!tokens.every((t) => typeof t === "string" && t.length > 0)) {
      throw new BadRequestError("tokens must be a non-empty array of strings");
    }
    await this.repo.deleteTokensForUser(user_id, tokens);
  }
}
