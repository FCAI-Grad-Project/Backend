import { env } from "../config/env";
import type { IEmailSender } from "../interfaces/IEmailSender";
import type { IMealApprovalPublisher } from "../interfaces/IMealApprovalPublisher";
import type { INotificationService } from "../interfaces/INotificationService";
import type { IUserRepository } from "../repositories/interfaces/IUserRepository";
import { sendEmail as realSendEmail } from "./email.publisher";
import { publishMealForApproval as realPublishMeal } from "./mealApprovalPublisher";
import { publishDetectionRequest as realPublishDetection } from "./foodDetectionPublisher";
import { ReminderNotificationService } from "../lib/notification.adapter";

// Single source of truth for queue publishers. In `testing` env we hand out
// no-op stubs so the integration tests (which boot the real app) never flood
// RabbitMQ / Redis and stop the downstream workers. Dev/prod get the real ones.
const isTest = env.server.env_type === "testing";

export const emailSender: IEmailSender = isTest ? async () => {} : realSendEmail;

export const mealApprovalPublisher: IMealApprovalPublisher = isTest
  ? async () => {}
  : realPublishMeal;

export type DetectionPublisher = typeof realPublishDetection;
export const detectionPublisher: DetectionPublisher = isTest
  ? async () => {}
  : realPublishDetection;

class NoOpNotificationService implements INotificationService {
  async publish_reminder_preferences(): Promise<void> {}
  async send_notification(): Promise<void> {}
}

export function makeNotificationService(
  userRepo: IUserRepository,
): INotificationService {
  return isTest
    ? new NoOpNotificationService()
    : new ReminderNotificationService(userRepo);
}
