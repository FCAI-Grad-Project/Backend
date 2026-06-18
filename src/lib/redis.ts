import Redis from "ioredis";
import { env } from "../config/env";

export const redis = new Redis({
  port: env.redis.port,
  host: env.redis.host,
});

export async function get_token_version(user_id: string): Promise<number> {
  const v = await redis.get(`token_version:${user_id}`);
  return v ? parseInt(v, 10) : 0;
}

export async function increment_token_version(user_id: string): Promise<void> {
  await redis.incr(`token_version:${user_id}`);
}
