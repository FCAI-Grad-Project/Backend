import express, { type Request, Router } from "express";
import { z } from "zod";
import { StatusCodes } from "http-status-codes";
import { auth_middleware } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/send_response";
import { db } from "../../lib/db";
import { PrismaRecipeRepository } from "../../repositories/prisma/PrismaRecipeRepository";
import { RecipeService } from "./recipes.service";
import { S3StorageService } from "../../lib/s3.adapter";

const MealTypeFilter = z.object({
  type: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]).optional(),
});

const service = new RecipeService(new PrismaRecipeRepository(db), new S3StorageService());
export const recipes_router: Router = express.Router();

recipes_router.get(
  "/featured",
  validateRequest(MealTypeFilter, "query"),
  async (req: Request, res) => {
    const { type } = req.parsed.query as { type?: string };
    const meals = await service.getFeatured(type);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: { meals } });
  },
);

recipes_router.get(
  "/recommended",
  auth_middleware,
  validateRequest(MealTypeFilter, "query"),
  async (req: Request, res) => {
    const { type } = req.parsed.query as { type?: string };
    const meals = await service.getRecommended(req.user!.id, type);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: { meals } });
  },
);
