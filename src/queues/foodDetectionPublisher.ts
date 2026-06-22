import type amqplib from "amqplib";
import { get_amqp_channel } from "../lib/rabbitmq";

interface MLDetectionRequest {
  detection_id: string;
  user_id: string;
  image_key: string;
  bucket: string;
}

const INPUT_QUEUE = "food_detection.requests";

let _initializedChannel: amqplib.Channel | null = null;

async function getChannel(): Promise<amqplib.Channel> {
  const ch = await get_amqp_channel();
  if (ch !== _initializedChannel) {
    await ch.assertQueue(INPUT_QUEUE, { durable: true });
    _initializedChannel = ch;
  }
  return ch;
}

export async function initFoodDetectionPublisher(): Promise<void> {
  await getChannel();
}

export async function publishDetectionRequest(payload : MLDetectionRequest ): Promise<void> {
  const ch = await getChannel();
  const ok = ch.sendToQueue(INPUT_QUEUE, Buffer.from(JSON.stringify(payload)), {
    persistent: true,
  });
  if (!ok) {
    await new Promise<void>((resolve) => ch.once("drain", resolve));
  }
}
