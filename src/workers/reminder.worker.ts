import cron from "node-cron";
import { Worker } from "bullmq";
import { env } from "../config/env";
import { send_notification } from "../lib/notifications/notification.service";
import { schedule_all_users_today } from "../queues/reminder.scheduler";
import type { ReminderJobData } from "../queues/reminder.queue";
import logger from "../utils/logger";

const worker = new Worker<ReminderJobData>(
  "reminders",
  async (job) => {
    const { user_id, meal } = job.data;
    const label = meal.charAt(0).toUpperCase() + meal.slice(1);
    await send_notification(
      user_id,
      `${label} reminder`,
      `Time for ${meal}! Don't forget to log your meal.`,
    );
  },
  { connection: { host: env.redis.host, port: env.redis.port } },
);

worker.on("failed", (job, err) =>
  logger.error(`Reminder job ${job?.id} failed: ${err.message}`),
);

logger.info("Reminder worker started");

schedule_all_users_today().catch((err) =>
  logger.error("Initial scheduling failed:", err),
);

cron.schedule("0 0 * * *", () => {
  schedule_all_users_today().catch((err) =>
    logger.error("Midnight rescheduling failed:", err),
  );
});
