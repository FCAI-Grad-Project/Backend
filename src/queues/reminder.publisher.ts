import { Queue } from "bullmq";
import { db } from "../lib/db";
import { env } from "../config/env";
import logger from "../utils/logger";

const connection = { host: env.redis.host, port: env.redis.port };
const reminderPrefQueue = new Queue("reminder-preferences", { connection });
const notificationQueue = new Queue("notification-send", { connection });

const MEAL_FIELDS = {
  breakfast: {
    reminder: "breakfast_reminder" as const,
    time: "breakfast_time" as const,
  },
  lunch: { reminder: "lunch_reminder" as const, time: "lunch_time" as const },
  dinner: {
    reminder: "dinner_reminder" as const,
    time: "dinner_time" as const,
  },
};

export async function publish_reminder_preferences(
  user_id: string,
): Promise<void> {
  const profile = await db.userProfile.findUnique({
    where: { user_id },
    select: {
      time_zone: true,
      user: {
        select: {
          settings: {
            select: {
              breakfast_reminder: true,
              breakfast_time: true,
              lunch_reminder: true,
              lunch_time: true,
              dinner_reminder: true,
              dinner_time: true,
            },
          },
        },
      },
    },
  });

  if (!profile?.user.settings) return;

  const settings = profile.user.settings;
  const meals = (["breakfast", "lunch", "dinner"] as const)
    .filter((meal) => settings[MEAL_FIELDS[meal].reminder])
    .map((meal) => ({ meal, time: settings[MEAL_FIELDS[meal].time] }));

  const payload = { user_id, time_zone: profile.time_zone, meals };

  await reminderPrefQueue.add("preferences", payload);

  logger.info(
    `Published reminder preferences for user ${user_id} (${meals.length} meals)`,
  );
}

export async function send_notification(
  user_id: string,
  title: string,
  body: string,
  data: Record<string, string>,
) {
  await notificationQueue.add("send", { user_id, title, body, data });
  logger.info(`Published notification for user ${user_id}`);
}
