import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { redis } from "../lib/redis";
import { env } from "../config/env";

const skip_in_test = () => process.env.ENV_TYPE === "testing";

// Returns true if the user is within their LLM message rate limit, false if exceeded.
export async function check_llm_rate_limit(user_id: string): Promise<boolean> {
  if (process.env.ENV_TYPE === "testing") return true;
  const key = `rl:llm:${user_id}`;
  const count = await (redis as any).incr(key);
  if (count === 1)
    await (redis as any).expire(key, env.llm.rate_limit_window_secs);
  return count <= env.llm.rate_limit_max_messages;
}

// Strict limiter for auth endpoints — brute-force / credential stuffing protection
export const auth_limiter = rateLimit({
  windowMs: env.rate_limit.auth_window_ms,
  limit: env.rate_limit.auth_limit,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skip_in_test,
  keyGenerator: (req) => ipKeyGenerator(req.ip as string),
  message: {
    success: false,
    message: "Too many attempts, please try again in 15 minutes.",
  },
  store: new RedisStore({
    sendCommand: ((...args: string[]) => (redis as any).call(...args)) as any,
    prefix: "rl:auth:",
  }),
});

// General limiter for all other API routes
export const api_limiter = rateLimit({
  windowMs: env.rate_limit.general_window_ms,
  limit: env.rate_limit.general_limit,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skip_in_test,
  keyGenerator: (req) => ipKeyGenerator(req.ip as string),
  message: {
    success: false,
    message: "Too many requests, please try again later.",
  },
  store: new RedisStore({
    sendCommand: ((...args: string[]) => (redis as any).call(...args)) as any,
    prefix: "rl:api:",
  }),
});
