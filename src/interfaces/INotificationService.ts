export interface INotificationService {
  publish_reminder_preferences(user_id: string): Promise<void>;
  send_notification(
    user_id: string,
    title: string,
    body: string,
    data: Record<string, string>,
  ): Promise<void>;
}
