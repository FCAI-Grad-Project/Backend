import express, { Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validateRequest";
import { db } from "../../lib/db";
import {
  AddMealToPlanSchema,
  CreateMealPlanSchema,
  MealPlanEntryParam,
  MealPlanIdParam,
  MealPlanListQuery,
  UpdateMealPlanSchema,
  UpdatePlanMealSchema,
} from "../../models/DTOs/mealplan.types";
import { MealPlanService } from "./mealplans.service";
import { PrismaMealPlanRepository } from "../../repositories/prisma/PrismaMealPlanRepository";
import { makeMealPlanController } from "./mealplans.controller";
import { S3StorageService } from "../../lib/s3.adapter";

const plan_service = new MealPlanService(
  new PrismaMealPlanRepository(db),
  new S3StorageService(),
);
const ctrl = makeMealPlanController(plan_service);

export const mealplans_router: Router = express.Router();

// --- Plan CRUD ----------------------------------------------------------------

mealplans_router.post(
  "/",
  auth_middleware,
  validateRequest(CreateMealPlanSchema, "body"),
  ctrl.createPlan,
);
mealplans_router.get(
  "/",
  auth_middleware,
  validateRequest(MealPlanListQuery, "query"),
  ctrl.getPlans,
);
mealplans_router.get(
  "/:planId",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  ctrl.getPlanById,
);
mealplans_router.patch(
  "/:planId",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  validateRequest(UpdateMealPlanSchema, "body"),
  ctrl.updatePlan,
);
mealplans_router.delete(
  "/:planId",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  ctrl.deletePlan,
);

// --- Meal Entries -------------------------------------------------------------

mealplans_router.post(
  "/:planId/meals",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  validateRequest(AddMealToPlanSchema, "body"),
  ctrl.addMeal,
);
mealplans_router.patch(
  "/:planId/meals/:entryId",
  auth_middleware,
  validateRequest(MealPlanEntryParam, "params"),
  validateRequest(UpdatePlanMealSchema, "body"),
  ctrl.updateMeal,
);
mealplans_router.delete(
  "/:planId/meals/:entryId",
  auth_middleware,
  validateRequest(MealPlanEntryParam, "params"),
  ctrl.removeMeal,
);

// --- Suggestions --------------------------------------------------------------

mealplans_router.get(
  "/:planId/suggest",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  ctrl.suggestMeals,
);

mealplans_router.post(
  "/:planId/autofill",
  auth_middleware,
  validateRequest(MealPlanIdParam, "params"),
  ctrl.autofillPlan,
);
