import express, { Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import * as goalController from "./goal.controller";
import { validateRequest } from "../../middleware/validateRequest";
import { setupProfileSchema } from "../../models/DTOs/setup.types";

export const goalRouter: Router = express.Router();

// Onboarding — called once right after registration
goalRouter.post(
  "/user/profile/setup",
  auth_middleware,
  validateRequest(setupProfileSchema),
  goalController.setupProfile,
);

// Goals CRUD
goalRouter.get("/me/goals",            auth_middleware, goalController.getGoals);
goalRouter.put("/me/goals",            auth_middleware, goalController.updateGoals);
goalRouter.post("/me/goals/recalculate", auth_middleware, goalController.recalculateGoals);

// Adaptation status snapshot
goalRouter.get("/me/goals/status", auth_middleware, goalController.getGoalsStatus);
