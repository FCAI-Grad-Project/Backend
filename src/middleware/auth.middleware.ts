import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { sendError } from "../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { env } from "../config/env";

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role_id: string;
  };
}

export const auth_middleware = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const auth_header = req.headers.authorization;

  if (!auth_header || !auth_header.startsWith("Bearer ")) {
    return sendError({
      res,
      statusCode: StatusCodes.UNAUTHORIZED,
      message: "No token provided",
    });
  }

  const token = auth_header.split(" ")[1];

  try {
    const decoded = jwt.verify(token!, env.auth.jwt_secret) as unknown as {
      id: string;
      email: string;
      role_id: string;
    };
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
    return sendError({
      res,
      statusCode: StatusCodes.UNAUTHORIZED,
      message: "Invalid or expired token",
    });
  }
};
