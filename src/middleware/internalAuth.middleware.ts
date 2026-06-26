import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";
import { sendError } from "../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { env } from "../config/env";

// Constant-time string comparison. Returns false fast on length mismatch
// (length is not secret) and uses timingSafeEqual on equal-length buffers.
function safe_equal(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

// Guards internal, service-to-service endpoints with a shared secret passed
// in the `x-internal-api-key` header. Rejects when the key is unconfigured,
// missing, or mismatched.
export const internal_auth_middleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const expected = env.internal.api_key;
  const provided = req.headers["x-internal-api-key"];

  if (
    !expected ||
    typeof provided !== "string" ||
    !safe_equal(provided, expected)
  ) {
    return sendError({
      res,
      statusCode: StatusCodes.UNAUTHORIZED,
      message: "Invalid internal API key",
    });
  }

  next();
};
