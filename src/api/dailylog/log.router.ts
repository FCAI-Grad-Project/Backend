import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { LogService } from "./log.service";
import { db } from "../../lib/db";
import { PrismaLogRepository } from "../../repositories/prisma/PrismaLogRepository";
import { S3StorageService } from "../../lib/s3.adapter";
import { AdaptationService } from "../goals/adaptation.service";
import { PrismaAdaptationRepository } from "../../repositories/prisma/PrismaAdaptationRepository";
import {
  AddIngredientEntryBody,
  AddMealEntryBody,
  BodyMeasurementsSchema,
  UpdateBodyMeasurementsScema,
  DailyLogBodyEntryParam,
  DailyLogDateParam,
  DailyLogIngredientEntryParam,
  DailyLogListQuery,
  DailyLogMealEntryParam,
  LogFromPlanBody,
  UpdateCoverImageBody,
  UpdateIngredientEntryBody,
  UpdateMealEntryBody,
  WaterSchema,
  type AddBodyMeasurementsType,
  type DailyLogListQueryType,
  type DateParamType,
  type UpdateBodyMeasurementsType,
  type WaterType,
} from "../../models/DTOs/log.types";
import { validateRequest } from "../../middleware/validateRequest";
import { PrismaMealPlanRepository } from "../../repositories/prisma/PrismaMealPlanRepository";
import { NotFoundError } from "../../errors/app.error";

const adaptationService = new AdaptationService(
  new PrismaAdaptationRepository(db),
);
const log_service = new LogService(
  new PrismaLogRepository(db),
  new S3StorageService(),
  (user_id) => adaptationService.maybe_adapt(user_id),
);
const mealplan_repo = new PrismaMealPlanRepository(db);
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

daily_log.get(
  "/body",
  auth_middleware,
  validateRequest(DailyLogListQuery, "query"),
  async (req: Request, res) => {
    const user = req.user!;
    const { page, limit, from, to } = req.parsed.query as DailyLogListQueryType;

    const measurements = await log_service.get_measurements_from_to(
      user.id,
      page,
      limit,
      from,
      to,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: measurements,
    });
  },
);

daily_log.post(
  "/from-plan/:entryId",
  auth_middleware,
  validateRequest(LogFromPlanBody),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const entryId = req.params.entryId as string;
    const portion_multiplier = req.body?.portion_multiplier ?? 1.0;

    const entry = await mealplan_repo.findEntry(entryId);
    if (!entry || entry.meal_plan.user_id !== user_id)
      throw new NotFoundError("Plan entry not found");

    const date = entry.planned_date.toISOString().slice(0, 10);
    const result = await log_service.add_meal_to_log(user_id, date, {
      meal_id: entry.meal_id,
      meal_type: entry.meal_type,
      portion_multiplier,
    });

    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: result });
  },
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

daily_log.post(
  "/:date/meals",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  validateRequest(AddMealEntryBody),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params as any;
    const meal_entry = req.body;

    const result = await log_service.add_meal_to_log(user_id, date, meal_entry);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.put(
  "/:date/meals/:entryId",
  auth_middleware,
  validateRequest(DailyLogMealEntryParam, "params"),
  validateRequest(UpdateMealEntryBody, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date, entryId } = req.parsed.params;
    const meal_entry = req.body;

    const result = await log_service.edit_meal_log(
      user_id,
      date,
      entryId,
      meal_entry,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.delete(
  "/:date/meals/:entryId",
  auth_middleware,
  validateRequest(DailyLogMealEntryParam, "params"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date, entryId } = req.parsed.params;
    const result = await log_service.delete_meal_log(user_id, date, entryId);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.post(
  "/:date/ingredients",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  validateRequest(AddIngredientEntryBody, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params as any;
    const ingredient_entry = req.body;

    const result = await log_service.add_ingredient_to_log(
      user_id,
      date,
      ingredient_entry,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.put(
  "/:date/ingredients/:entryId",
  auth_middleware,
  validateRequest(DailyLogIngredientEntryParam, "params"),
  validateRequest(UpdateIngredientEntryBody, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date, entryId } = req.parsed.params;
    const ingredient_entry = req.body;

    const result = await log_service.edit_ingredient_log(
      user_id,
      date,
      entryId,
      ingredient_entry,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.delete(
  "/:date/ingredients/:entryId",
  auth_middleware,
  validateRequest(DailyLogIngredientEntryParam, "params"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date, entryId } = req.parsed.params;

    const result = await log_service.delete_ingredient_log(
      user_id,
      date,
      entryId,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.patch(
  "/:date/cover",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  validateRequest(UpdateCoverImageBody, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params as DateParamType;
    const { meal_type, image_key } = req.body;
    await log_service.set_cover_image(user_id, date, meal_type, image_key);
    return sendSuccess({ res, statusCode: StatusCodes.OK });
  },
);

daily_log.post("/:date/photo", auth_middleware, async (req: Request, res) => {
  return sendError({
    res,
    statusCode: StatusCodes.NOT_IMPLEMENTED,
    message: "WIP: NOT IMPLEMENTED YET",
  });
});

daily_log.put(
  "/:date/photo/:entryId",
  auth_middleware,
  async (req: Request, res) => {
    return sendError({
      res,
      statusCode: StatusCodes.NOT_IMPLEMENTED,
      message: "WIP: NOT IMPLEMENTED YET",
    });
  },
);

daily_log.delete(
  "/:date/photo/:entryId",
  auth_middleware,
  async (req: Request, res) => {
    return sendError({
      res,
      statusCode: StatusCodes.NOT_IMPLEMENTED,
      message: "WIP: NOT IMPLEMENTED YET",
    });
  },
);

daily_log.post(
  "/:date/body",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  validateRequest(BodyMeasurementsSchema, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params as DateParamType;
    const body_measurment = req.body as AddBodyMeasurementsType;

    const result = await log_service.add_body_measurement(
      user_id,
      date,
      body_measurment,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: result,
    });
  },
);

daily_log.put(
  "/:date/body/:entryId",
  auth_middleware,
  validateRequest(DailyLogBodyEntryParam, "params"),
  validateRequest(UpdateBodyMeasurementsScema, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date, entryId } = req.parsed.params;
    const body = req.body as UpdateBodyMeasurementsType;

    const result = await log_service.edit_body_measurement(
      user_id,
      entryId,
      body,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: result,
    });
  },
);

daily_log.delete(
  "/:date/body/:entryId",
  auth_middleware,
  validateRequest(DailyLogBodyEntryParam, "params"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date, entryId } = req.parsed.params;

    await log_service.delete_body_measurement(user_id, entryId);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
    });
  },
);

daily_log.post(
  "/:date/water",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  validateRequest(WaterSchema, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params;
    const { water_ml } = req.body as WaterType;
    const result = await log_service.add_water_cup(user_id, date, water_ml);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

daily_log.get(
  "/:date/water",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params;
    const result = await log_service.get_water(user_id, date);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

daily_log.delete(
  "/:date/water",
  auth_middleware,
  validateRequest(DailyLogDateParam, "params"),
  validateRequest(WaterSchema, "body"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { date } = req.parsed.params;
    const { water_ml } = req.body as WaterType;
    const result = await log_service.delete_water(user_id, date, water_ml);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);
