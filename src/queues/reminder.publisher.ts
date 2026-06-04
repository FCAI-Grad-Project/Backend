import { Queue } from "bullmq";
import { env } from "../config/env";
import logger from "../utils/logger";

const connection = { host: env.redis.host, port: env.redis.port };
export const reminderPrefQueue = new Queue("reminder-preferences", {
  connection,
});
export const notificationQueue = new Queue("notification-send", { connection });

export async function send_notification(
  user_id: string,
  title: string,
  body: string,
  data: Record<string, string>,
) {
  await notificationQueue.add("send", { user_id, title, body, data });
  logger.info(`Published notification for user ${user_id}`);
}
