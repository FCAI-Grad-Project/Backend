import type amqplib from "amqplib";
import { get_amqp_channel } from "../lib/rabbitmq";
import { env } from "../config/env";

const QUEUE = "email_queue";
const RETRY_QUEUE = "email_retry_queue";
const FROM_EMAIL = env.mail.from ?? "noreply@example.com";
const FROM_NAME = "App";

interface SendEmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

let _initializedChannel: amqplib.Channel | null = null;

async function getChannel(): Promise<amqplib.Channel> {
  const ch = await get_amqp_channel();
  if (ch !== _initializedChannel) {
    await ch.assertQueue(QUEUE, {
      durable: true,
      arguments: {
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": RETRY_QUEUE,
      },
    });
    _initializedChannel = ch;
  }
  return ch;
}

export async function sendEmail({
  to,
  subject,
  html,
  text,
}: SendEmailOptions): Promise<void> {
  const payload = {
    from: { email: FROM_EMAIL, name: FROM_NAME },
    to: [{ email: to }],
    subject,
    html,
    text,
  };

  const ch = await getChannel();
  const ok = ch.sendToQueue(QUEUE, Buffer.from(JSON.stringify(payload)), {
    persistent: true,
  });
  if (!ok) {
    await new Promise<void>((resolve) => ch.once("drain", resolve));
  }
}
