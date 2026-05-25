import { DateTime } from "luxon";
import { db } from "../lib/db";
import { reminder_queue } from "./reminder.queue";
import logger from "../utils/logger";

const MEALS = ["breakfast", "lunch", "dinner"] as const;

const MEAL_FIELDS = {
  breakfast: { reminder: "breakfast_reminder", time: "breakfast_time" },
  lunch: { reminder: "lunch_reminder", time: "lunch_time" },
  dinner: { reminder: "dinner_reminder", time: "dinner_time" },
} as const;

function local_time_to_luxon(time_zone: string, time_str: string): DateTime {
  const [hour, minute] = time_str.split(":").map(Number);
  return DateTime.now()
    .setZone(time_zone)
    .set({ hour, minute, second: 0, millisecond: 0 });
}

export async function reschedule_user_reminders(user_id: string): Promise<void> {
  const profile = await db.userProfile.findUnique({
    where: { user_id },
    select: {
      time_zone: true,
      user: {
        select: {
          device_tokens: { select: { token: true }, take: 1 },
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

  if (!profile?.user.settings || profile.user.device_tokens.length === 0) return;

  const today = DateTime.now().setZone(profile.time_zone).toISODate()!;
  const settings = profile.user.settings;

  for (const meal of MEALS) {
    const existing = await reminder_queue.getJob(`${user_id}:${meal}:${today}`);
    await existing?.remove();
  }

  for (const meal of MEALS) {
    const { reminder, time } = MEAL_FIELDS[meal];
    if (!settings[reminder]) continue;

    const fire_at = local_time_to_luxon(profile.time_zone, settings[time]);
    const delay = fire_at.toMillis() - Date.now();
    if (delay <= 0) continue;

    await reminder_queue.add(
      "send-reminder",
      { user_id, meal },
      { jobId: `${user_id}:${meal}:${today}`, delay },
    );
  }
}

export async function schedule_all_users_today(): Promise<void> {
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

    const today = DateTime.now().setZone(profile.time_zone).toISODate()!;

    for (const meal of MEALS) {
      const { reminder, time } = MEAL_FIELDS[meal];
      if (!settings[reminder]) continue;

      const fire_at = local_time_to_luxon(profile.time_zone, settings[time]);
      const delay = fire_at.toMillis() - Date.now();
      if (delay <= 0) continue;

      await reminder_queue.add(
        "send-reminder",
        { user_id: profile.user_id, meal },
        { jobId: `${profile.user_id}:${meal}:${today}`, delay },
      );
    }
  }

  logger.info(`Scheduled reminders for ${candidates.length} user(s)`);
}
