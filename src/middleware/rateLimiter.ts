import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env";

const rateLimiter = rateLimit({
  legacyHeaders: true,
  limit: env.rate_limiter.max_requests,
  message: "Too many requests, please try again later.",
  standardHeaders: true,
  windowMs: 15 * 60 * env.rate_limiter.window_ms,
  keyGenerator: (req) => ipKeyGenerator(req.ip as string),
});

export default rateLimiter;
