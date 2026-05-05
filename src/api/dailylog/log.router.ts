import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { upload } from "../../middleware/upload.handler";
import { LogService } from "./log.service";
import {
  DailyLogDateParam,
  DailyLogListQuery,
  type DailyLogListQueryType,
} from "../../models/DTOs/log.types";
import { validateRequest } from "../../middleware/validateRequest";

const log_service = new LogService();
export const daily_log: Router = express.Router();

daily_log.get(
  "/",
  auth_middleware,
  validateRequest(DailyLogListQuery, "query"),
  async (req: Request, res) => {
    const user = req.user!;
    const { page, limit, from, to } = req.parsed.query as DailyLogListQueryType;
    const logs = await log_service.get_log_from_to(
      user.id,
      page,
      limit,
      from,
      to,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: logs,
    });
  },
);

daily_log.post("/:date", auth_middleware, async (req: Request, res) => {
  const user = req.user!;
  const date = req.params.date;
  const data = req.body;

  const log = await log_service.create_log(user.id, date);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: log,
  });
});

daily_log.post(
  "/:date/photo",
  auth_middleware,
  upload.single("file"),
  async (req: Request, res) => {},
);

daily_log.get(
  "/:date",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  async (req: Request, res) => {
    const user = req.user!;
    const { date } = req.parsed.params;

    const log = await log_service.get_log(user.id, date);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: log,
    });
  },
);

daily_log.put("/:date", auth_middleware, async (req: Request, res) => {});
