import type { PrismaDeviceRepository } from "../../repositories/prisma/PrismaDeviceRepository";
import type { INotificationService } from "../../interfaces/INotificationService";
import type { IEmailSender } from "../../interfaces/IEmailSender";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";

export class DeviceService {
  constructor(
    private repo: PrismaDeviceRepository,
    private notifications: INotificationService,
    private sendEmail: IEmailSender,
  ) {}

  async registerToken(user_id: string, token: string, platform: string): Promise<void> {
    if (!token || !platform) {
      throw new AppError("token and platform are required", StatusCodes.BAD_REQUEST);
    }
    if (platform !== "android" && platform !== "ios" && platform !== "web") {
      throw new AppError("platform must be 'android' or 'ios' or web", StatusCodes.BAD_REQUEST);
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
    if (!token) throw new AppError("token is required", StatusCodes.BAD_REQUEST);
    await this.repo.deleteToken(user_id, token);
  }
}
