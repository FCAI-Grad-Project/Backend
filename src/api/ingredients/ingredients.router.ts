import express, { Router } from "express";

import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";

import { sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { IngredientService } from "./ingredient.service";
import { validateRequest } from "../../middleware/validateRequest";
import {
  UpdateMealSchema,
  type UpdateMealInput,
} from "../../models/DTOs/meal.types";
import {
  AddAlternativesSchema,
  CreateIngredientSchema,
  UpdateIngredientSchema,
  type CreateAltIngredientInput,
  type CreateIngredientInput,
  type UpdateIngredientInput,
} from "../../models/DTOs/ingredient.types";
import { onlyAdmin } from "../../middleware/authorization.middleware";

const ing_service = new IngredientService();
export const ingredients_router: Router = express.Router();

ingredients_router.get("/", async (req, res) => {
  const { page, limit, search, type } = req.query as Record<string, string>;

  const ingredients = await ing_service.get_ingredients(
    Number(page),
    Number(limit),
    search,
    type,
  );
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: ingredients,
  });
});
ingredients_router.post(
  "/",
  auth_middleware,
  validateRequest(CreateIngredientSchema),
  async (req: AuthRequest, res) => {
    const data: CreateIngredientInput = req.body;
    const user = req.user!;

    const ingredient = await ing_service.create_ingredient(data, user.id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: ingredient,
    });
  },
);

ingredients_router.get("/:ingredient_id", async (req, res) => {
  const ing_id: string = req.params.ingredient_id;
  const ingredient = await ing_service.get_ingredient(ing_id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: ingredient,
  });
});

ingredients_router.put(
  "/:ingredient_id",
  auth_middleware,
  validateRequest(UpdateIngredientSchema),
  async (req: AuthRequest, res) => {
    const id = req.params.ingredient_id as string;
    const data: UpdateIngredientInput = req.body;

    const ingredient = await ing_service.update_ingredient(id, data);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: ingredient,
    });
  },
);

ingredients_router.delete(
  "/:ingredient_id",
  auth_middleware,
  async (req: AuthRequest, res) => {
    const user = req.user!;
    const id = req.params.ingredient_id as string;

    await ing_service.delete_ingredient(id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: `ingredient id: ${id} deleted successfully`,
    });
  },
);

ingredients_router.get("/:ingredient_id/alternatives", async (req, res) => {
  const ingredient_id = req.params.ingredient_id as string;
  const alts = await ing_service.get_ingredient_alts(ingredient_id);

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: alts,
  });
});

ingredients_router.post(
  "/:ingredient_id/alternatives",
  auth_middleware,
  onlyAdmin,
  validateRequest(AddAlternativesSchema),
  async (req, res) => {
    const main_ing_id = req.params.ingredient_id as string;
    const { alternative_ids } = req.body;
    const result = await ing_service.create_alt_ingredient(
      main_ing_id,
      alternative_ids,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: result,
    });
  },
);

ingredients_router.delete(
  "/:ingredient_id/alternatives/:alt_ing_id",
  onlyAdmin,
  async (req, res) => {
    const ingredient_id = req.params.ingredient_id as string;
    const alt_ing_id = req.params.alt_ing_id as string;

    await ing_service.delete_ingredient_alt(ingredient_id, alt_ing_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: `deleted successfully`,
    });
  },
);
