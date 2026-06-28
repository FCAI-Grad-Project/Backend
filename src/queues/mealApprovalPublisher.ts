import type amqplib from "amqplib";
import { get_amqp_channel } from "../lib/rabbitmq";

const INPUT_QUEUE = "meal.public_approval.input";
const RETRY_QUEUE = "meal.public_approval.retry";

let _initializedChannel: amqplib.Channel | null = null;

async function getChannel(): Promise<amqplib.Channel> {
  const ch = await get_amqp_channel();
  if (ch !== _initializedChannel) {
    await ch.assertQueue(INPUT_QUEUE, {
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

export async function publishMealForApproval(
  meal: Record<string, unknown>,
): Promise<void> {
  const ch = await getChannel();
  const payload = { data: meal };
  const ok = ch.sendToQueue(INPUT_QUEUE, Buffer.from(JSON.stringify(payload)), {
    persistent: true,
  });
  if (!ok) {
    await new Promise<void>((resolve) => ch.once("drain", resolve));
  }
}
