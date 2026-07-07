import express, { Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { makeGoalController } from "./goal.controller";
import { GoalService } from "./goal.service";
import { PrismaGoalRepository } from "../../repositories/prisma/PrismaGoalRepository";
import { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import { makeNotificationService } from "../../queues";
import { db } from "../../lib/db";
import { validateRequest } from "../../middleware/validateRequest";
import { setupProfileSchema } from "../../models/DTOs/setup.types";
import { updateUserGoalsRequestSchema } from "../../models/DTOs/goals.types";

export const goalRouter: Router = express.Router();

const goal_service = new GoalService(
  new PrismaGoalRepository(db),
  makeNotificationService(new PrismaUserRepository(db)),
);
const goalController = makeGoalController(goal_service);

goalRouter.post(
  "/user/profile/setup",
  auth_middleware,
  validateRequest(setupProfileSchema),
  goalController.setupProfile,
);

goalRouter.get("/me/goals",              auth_middleware, goalController.getGoals);
goalRouter.put("/me/goals",              auth_middleware, validateRequest(updateUserGoalsRequestSchema), goalController.updateGoals);
goalRouter.post("/me/goals/recalculate", auth_middleware, goalController.recalculateGoals);
goalRouter.get("/me/goals/status",       auth_middleware, goalController.getGoalsStatus);
