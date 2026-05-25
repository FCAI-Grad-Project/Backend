import { Queue } from "bullmq";
import { env } from "../config/env";

export interface ReminderJobData {
  user_id: string;
  meal: "breakfast" | "lunch" | "dinner";
}

export const reminder_queue = new Queue<ReminderJobData>("reminders", {
  connection: { host: env.redis.host, port: env.redis.port },
  defaultJobOptions: {
    removeOnComplete: true,
    removeOnFail: 100,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
  },
});
