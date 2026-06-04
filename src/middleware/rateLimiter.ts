import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { redis } from "../lib/redis";
const skip_in_test = () => process.env.ENV_TYPE === "testing";

// Strict limiter for auth endpoints — brute-force / credential stuffing protection
export const auth_limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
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
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 200,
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
