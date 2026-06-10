import express, { type Request, Router } from "express";
import { StatusCodes } from "http-status-codes";
import { auth_middleware } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/send_response";
import {
  AddMealToPlanSchema,
  CreateMealPlanSchema,
  MealPlanEntryParam,
  MealPlanIdParam,
  MealPlanListQuery,
  UpdateMealPlanSchema,
  UpdatePlanMealSchema,
  type AddMealToPlanInput,
  type MealPlanEntryParamType,
  type MealPlanIdParamType,
  type MealPlanListQueryType,
  type UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";
import { MealPlanService } from "./mealplans.service";

const plan_service = new MealPlanService();
export const mealplans_router: Router = express.Router();

// ─── Plan CRUD ────────────────────────────────────────────────────────────────

mealplans_router.post(
  "/",
  auth_middleware,
  validateRequest(CreateMealPlanSchema, "body"),
  async (req: Request, res) => {
    const plan = await plan_service.create_plan(req.user!.id, req.body);
    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: plan });
  },
);

mealplans_router.get(
  "/",
  auth_middleware,
  validateRequest(MealPlanListQuery, "query"),
  async (req: Request, res) => {
    const { page, limit } = req.parsed.query as MealPlanListQueryType;
    const result = await plan_service.get_plans(req.user!.id, page, limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

mealplans_router.get(
  "/:planId",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  async (req: Request, res) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const plan = await plan_service.get_plan_by_id(req.user!.id, planId);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: plan });
  },
);

mealplans_router.patch(
  "/:planId",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  validateRequest(UpdateMealPlanSchema, "body"),
  async (req: Request, res) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const plan = await plan_service.update_plan(req.user!.id, planId, req.body);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: plan });
  },
);

mealplans_router.delete(
  "/:planId",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  async (req: Request, res) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    await plan_service.delete_plan(req.user!.id, planId);
    return sendSuccess({ res, statusCode: StatusCodes.OK, message: "Meal plan deleted" });
  },
);

// ─── Meal Entries ─────────────────────────────────────────────────────────────

mealplans_router.post(
  "/:planId/meals",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  validateRequest(AddMealToPlanSchema, "body"),
  async (req: Request, res) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const entry = await plan_service.add_meal_to_plan(
      req.user!.id,
      planId,
      req.body as AddMealToPlanInput,
    );
    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: entry });
  },
);

mealplans_router.patch(
  "/:planId/meals/:entryId",
  auth_middleware,
  validateRequest(MealPlanEntryParam, "params"),
  validateRequest(UpdatePlanMealSchema, "body"),
  async (req: Request, res) => {
    const { planId, entryId } = req.parsed.params as MealPlanEntryParamType;
    const entry = await plan_service.update_plan_meal(
      req.user!.id,
      planId,
      entryId,
      req.body as UpdatePlanMealInput,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: entry });
  },
);

mealplans_router.delete(
  "/:planId/meals/:entryId",
  auth_middleware,
  validateRequest(MealPlanEntryParam, "params"),
  async (req: Request, res) => {
    const { planId, entryId } = req.parsed.params as MealPlanEntryParamType;
    await plan_service.remove_meal_from_plan(req.user!.id, planId, entryId);
    return sendSuccess({ res, statusCode: StatusCodes.OK, message: "Entry removed" });
  },
);

// ─── Suggestions ──────────────────────────────────────────────────────────────

mealplans_router.get(
  "/:planId/suggest",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  async (req: Request, res) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const suggestions = await plan_service.suggest_meals_for_plan(req.user!.id, planId);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: suggestions });
  },
);
