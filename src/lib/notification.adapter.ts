import type { INotificationService } from "../interfaces/INotificationService";
import type { IUserRepository } from "../repositories/interfaces/IUserRepository";
import { Queue } from "bullmq";
import { env } from "../config/env";
import logger from "../utils/logger";

const connection = { host: env.redis.host, port: env.redis.port };
const reminderPrefQueue = new Queue("reminder-preferences", { connection });
const notificationQueue = new Queue("notification-send", { connection });

export class ReminderNotificationService implements INotificationService {
  constructor(private userRepo: IUserRepository) {}

  async publish_reminder_preferences(user_id: string): Promise<void> {
    const profile = await this.userRepo.findProfileWithSettings(user_id);

    if (!profile?.user.settings) return;

    const settings = profile.user.settings;

    if (!settings.notifications_enabled || !settings.meal_reminders_enabled) {
      const payload = { user_id, time_zone: profile.time_zone, meals: [] };
      await reminderPrefQueue.add("preferences", payload);
      logger.info(`Cleared meal reminders for user ${user_id}`);
      return;
    }

    const meals = (["breakfast", "lunch", "dinner"] as const).map((meal) => ({
      meal,
      time: settings[`${meal}_time` as const],
    }));

    const payload = { user_id, time_zone: profile.time_zone, meals };
    await reminderPrefQueue.add("preferences", payload);

    logger.info(`Published reminder preferences for user ${user_id} (${meals.length} meals)`);
  }

  async send_notification(
    user_id: string,
    title: string,
    body: string,
    data: Record<string, string>,
  ): Promise<void> {
    await notificationQueue.add("send", { user_id, title, body, data });
    logger.info(`Published notification for user ${user_id}`);
  }
}
