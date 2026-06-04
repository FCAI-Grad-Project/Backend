import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { validateRequest } from "../../middleware/validateRequest";
import {
  StatsQuery,
  type StatsQueryType,
} from "../../models/DTOs/analytics.types";
import { AnalyticsService } from "./analytics.service";
import { db } from "../../lib/db";
import { PrismaAnalyticsRepository } from "../../repositories/prisma/PrismaAnalyticsRepository";

const analytics_service = new AnalyticsService(
  new PrismaAnalyticsRepository(db),
);
export const analytics_router: Router = express.Router();

analytics_router.get(
  "/stats",
  auth_middleware,
  validateRequest(StatsQuery, "query"),
  async (req: Request, res) => {
    const user = req.user!;
    const { from, to } = req.parsed.query as StatsQueryType;
    const stats = await analytics_service.get_stats(user.id, from, to);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: stats });
  },
);
