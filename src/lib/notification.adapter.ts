import type { INotificationService } from "../interfaces/INotificationService";
import type { IUserRepository } from "../repositories/interfaces/IUserRepository";
import { Queue } from "bullmq";
import { env } from "../config/env";
import logger from "../utils/logger";

const connection = { host: env.redis.host, port: env.redis.port };
const reminderPrefQueue = new Queue("reminder-preferences", { connection });
const notificationQueue = new Queue("notification-send", { connection });

// Full-state snapshot: the consumer must replace the user's schedule, not merge.
export interface ReminderPreferencesPayload {
  user_id: string;
  time_zone: string; // IANA tz from UserProfile
  meals: { meal: "breakfast" | "lunch" | "dinner"; time: string }[]; // "HH:MM" 24h; [] when disabled
  water: {
    enabled: boolean;
    goal_ml: number;
    cup_size_ml: number;
  };
}

export class ReminderNotificationService implements INotificationService {
  constructor(private userRepo: IUserRepository) {}

  async publish_reminder_preferences(user_id: string): Promise<void> {
    const profile = await this.userRepo.findProfileWithSettings(user_id);

    if (!profile?.user.settings) return;

    const settings = profile.user.settings;

    const meals: ReminderPreferencesPayload["meals"] =
      settings.notifications_enabled && settings.meal_reminders_enabled
        ? (["breakfast", "lunch", "dinner"] as const).map((meal) => ({
            meal,
            time: settings[`${meal}_time` as const],
          }))
        : [];

    const payload: ReminderPreferencesPayload = {
      user_id,
      time_zone: profile.time_zone,
      meals,
      water: {
        enabled:
          settings.notifications_enabled && settings.water_reminder_enabled,
        goal_ml: settings.water_goal_ml,
        cup_size_ml: settings.water_cup_size_ml,
      },
    };
    await reminderPrefQueue.add("preferences", payload);

    logger.info(
      `Published reminder preferences for user ${user_id} (${meals.length} meals, water ${payload.water.enabled ? "on" : "off"})`,
    );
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
