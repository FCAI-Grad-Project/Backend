import express, { Router } from "express";

import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";

import { sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { IngredientService } from "./ingredient.service";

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
ingredients_router.post("/", async (req, res) => {});

ingredients_router.get("/:ingredient_id", async (req, res) => {
  const ing_id: string = req.params.ingredient_id;
  const ingredient = await ing_service.get_ingredient(ing_id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: ingredient,
  });
});

ingredients_router.put("/:ingredient_id", async (req, res) => {});

ingredients_router.delete("/:ingredient_id", async (req, res) => {});

ingredients_router.get("/:ingredient_id/alternatives", async (req, res) => {});

ingredients_router.post("/:ingredient_id/alternatives", async (req, res) => {});

ingredients_router.post(
  "/:ingredient_id/alternatives/:alt_ing_id",
  async (req, res) => {},
);
