import amqplib from "amqplib";
import { env } from "../config/env";
import logger from "../utils/logger";

let channel: amqplib.Channel | null = null;

export async function get_amqp_channel(): Promise<amqplib.Channel> {
  if (channel) return channel;

  const conn = await amqplib.connect(env.rabbitmq.url);

  conn.on("error", (err) => {
    logger.error({ err }, "RabbitMQ connection error");
    channel = null;
  });
  conn.on("close", () => {
    logger.warn("RabbitMQ connection closed");
    channel = null;
  });

  channel = await conn.createChannel();
  return channel;
}
