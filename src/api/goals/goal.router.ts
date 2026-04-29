import express, { Router } from "express";
import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";
import * as goalController from "./goal.controller";
import { validateRequest } from "../../middleware/validateRequest";
import { userProfileSchema } from "../../models/DTOs";



export const goalRouter: Router = express.Router();


goalRouter.get("/me/goals", auth_middleware, goalController.getGoals);
goalRouter.put("/me/goals", auth_middleware, goalController.updateGoals);
goalRouter.post("/me/goals/recalculate", auth_middleware, goalController.recalculateGoals);
