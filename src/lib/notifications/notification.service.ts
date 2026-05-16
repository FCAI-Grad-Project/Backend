import admin from "firebase-admin";
import { env } from "../../config/env";
import { db } from "../db";
import logger from "../../utils/logger";

let initialized = false;

function get_app(): admin.app.App {
  if (!initialized) {
    const service_account = JSON.parse(env.firebase.service_account_json);
    admin.initializeApp({
      credential: admin.credential.cert(service_account),
    });
    initialized = true;
  }
  return admin.app();
}

export async function send_notification(
  user_id: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  const tokens = await db.deviceToken.findMany({
    where: { user_id },
    select: { token: true },
  });

  if (tokens.length === 0) return;

  const fcm_tokens = tokens.map((t) => t.token);
  const messaging = get_app().messaging();

  const response = await messaging.sendEachForMulticast({
    tokens: fcm_tokens,
    notification: { title, body },
    data,
  });

  // Remove tokens that are no longer valid
  const stale_tokens: string[] = [];
  response.responses.forEach((r, i) => {
    if (!r.success && r.error?.code === "messaging/registration-token-not-registered") {
      stale_tokens.push(fcm_tokens[i]);
    }
  });

  if (stale_tokens.length > 0) {
    await db.deviceToken.deleteMany({ where: { token: { in: stale_tokens } } });
    logger.debug(`Removed ${stale_tokens.length} stale FCM token(s) for user ${user_id}`);
  }
}
