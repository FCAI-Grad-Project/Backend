import cron from "node-cron";
import { db } from "../lib/db";
import { send_notification } from "../lib/notifications/notification.service";
import logger from "../utils/logger";

const MEAL_FIELDS = [
  {
    reminder: "breakfast_reminder",
    time: "breakfast_time",
    label: "Breakfast",
  },
  { reminder: "lunch_reminder", time: "lunch_time", label: "Lunch" },
  { reminder: "dinner_reminder", time: "dinner_time", label: "Dinner" },
] as const;

async function fire_reminders() {
  const now_utc = new Date();

  // Load all users who have at least one reminder on and own at least one device token
  const candidates = await db.userProfile.findMany({
    where: {
      user: {
        device_tokens: { some: {} },
        settings: {
          OR: [
            { breakfast_reminder: true },
            { lunch_reminder: true },
            { dinner_reminder: true },
          ],
        },
      },
    },
    select: {
      user_id: true,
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

  for (const profile of candidates) {
    const settings = profile.user.settings;
    if (!settings) continue;

    // Convert current UTC time to the user's local time
    const local_time_str = now_utc.toLocaleTimeString("en-GB", {
      timeZone: profile.time_zone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }); // → "HH:MM"

    for (const meal of MEAL_FIELDS) {
      if (!settings[meal.reminder]) continue;
      if (settings[meal.time] !== local_time_str) continue;

      send_notification(
        profile.user_id,
        `${meal.label} reminder`,
        `Time for ${meal.label.toLowerCase()}! Don't forget to log your meal.`,
      ).catch((err) =>
        logger.error(`FCM error for user ${profile.user_id}: ${err}`),
      );
    }
  }
}

logger.info("Reminder worker started");

// Runs at the start of every minute
cron.schedule("* * * * *", () => {
  fire_reminders().catch((err) => logger.error("fire_reminders error:", err));
});
