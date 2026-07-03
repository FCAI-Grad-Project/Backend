import express, { type Request, Router } from "express";

import { auth_middleware } from "../../middleware/auth.middleware";

import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { IngredientService } from "./ingredient.service";
import { PrismaIngredientRepository } from "../../repositories/prisma/PrismaIngredientRepository";
import { S3StorageService } from "../../lib/s3.adapter";
import { validateRequest } from "../../middleware/validateRequest";
import {
  AddAlternativesSchema,
  CreateIngredientSchema,
  CreatePortionSchema,
  UpdateIngredientSchema,
  UpdatePortionSchema,
  IngredientSearchQuerySchema,
  type CreateIngredientInput,
  type IngredientSearchQueryType,
  type UpdateIngredientInput,
} from "../../models/DTOs/ingredient.types";
import {
  PaginationSchema,
  type PaginationType,
} from "../../models/DTOs/shared.types";
import { onlyAdmin } from "../../middleware/authorization.middleware";
import { db } from "../../lib/db";
import { upload } from "../../middleware/upload.handler";
import logger from "../../utils/logger";

const ing_repo = new PrismaIngredientRepository(db);
const ing_service = new IngredientService(ing_repo, new S3StorageService());
export const ingredients_router: Router = express.Router();

ingredients_router.get(
  "/",
  validateRequest(IngredientSearchQuerySchema, "query"),
  async (req, res) => {
    const { page, limit, search, type } = req.parsed
      .query as IngredientSearchQueryType;

    const ingredients = await ing_service.get_ingredients(
      page,
      limit,
      search,
      type,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: ingredients,
    });
  },
);

ingredients_router.post(
  "/",
  auth_middleware,
  onlyAdmin,
  validateRequest(CreateIngredientSchema),
  async (req: Request, res) => {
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

ingredients_router.get(
  "/favorites",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;

    const ingredients = await ing_service.get_users_fav_ingredients(user.id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: ingredients,
    });
  },
);

ingredients_router.get(
  "/history",
  auth_middleware,
  validateRequest(PaginationSchema, "query"),
  async (req: Request, res) => {
    const user = req.user!;
    const { page, limit } = req.parsed.query as PaginationType;

    const ingredients = await ing_service.get_users_history(
      user.id,
      page,
      limit,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: ingredients,
    });
  },
);

ingredients_router.post(
  "/:id/upload",
  auth_middleware,
  onlyAdmin,
  upload.single("file"),
  async (req: Request, res) => {
    const ingredient_id = req.params.id as string;
    const user_id = req.user!.id;
    const image = req.file;

    if (!image) {
      logger.debug(`Note meal image not uploaded`);
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "image has not been uploaded",
      });
    }

    const ingredient = await ing_service.upload_ing_image(
      ingredient_id,
      user_id,
      image,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      message: "image has been uploaded successfully",
      data: ingredient,
    });
  },
);

ingredients_router.delete(
  "/:id/photo",
  auth_middleware,
  onlyAdmin,
  async (req: Request, res) => {
    const ingredient_id = req.params.id as string;

    const ingredient = await ing_service.delete_ing_image(ingredient_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: "image has been deleted successfully",
      data: ingredient,
    });
  },
);

ingredients_router.get(
  "/recent",
  auth_middleware,
  validateRequest(PaginationSchema, "query"),
  async (req: Request, res) => {
    const { limit } = req.parsed.query as PaginationType;
    const data = await ing_service.get_recent_ingredients(req.user!.id, limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data });
  },
);

ingredients_router.get("/barcode/:barcode", async (req, res) => {
  const barcode = req.params.barcode;
  const ingredient = await ing_service.get_ingredient_by_barcode(barcode);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: ingredient,
  });
}); //new route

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
  onlyAdmin,
  validateRequest(UpdateIngredientSchema),
  async (req: Request, res) => {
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
  onlyAdmin,
  async (req: Request, res) => {
    const id = req.params.ingredient_id as string;
    const result = await ing_service.delete_ingredient(id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: `ingredient id: ${id} deleted successfully`,
      data: {
        result,
      },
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
  auth_middleware,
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

// --- Portions (measurable units) ---

ingredients_router.get(
  "/:ingredient_id/portions",
  async (req: Request, res) => {
    const ingredient_id = req.params.ingredient_id as string;
    const portions = await ing_service.get_portions(ingredient_id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: portions,
    });
  },
);

ingredients_router.post(
  "/:ingredient_id/portions",
  auth_middleware,
  onlyAdmin,
  validateRequest(CreatePortionSchema),
  async (req: Request, res) => {
    const ingredient_id = req.params.ingredient_id as string;
    const portion = await ing_service.create_portion(ingredient_id, req.body);
    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: portion,
    });
  },
);

ingredients_router.put(
  "/:ingredient_id/portions/:portion_id",
  auth_middleware,
  onlyAdmin,
  validateRequest(UpdatePortionSchema),
  async (req: Request, res) => {
    const ingredient_id = req.params.ingredient_id as string;
    const portion_id = req.params.portion_id as string;
    const portion = await ing_service.update_portion(
      ingredient_id,
      portion_id,
      req.body,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: portion,
    });
  },
);

ingredients_router.delete(
  "/:ingredient_id/portions/:portion_id",
  auth_middleware,
  onlyAdmin,
  async (req: Request, res) => {
    const ingredient_id = req.params.ingredient_id as string;
    const portion_id = req.params.portion_id as string;
    await ing_service.delete_portion(ingredient_id, portion_id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: "portion deleted successfully",
    });
  },
);

ingredients_router.post(
  "/:ingredient_id/favorites",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const ingredient_id = req.params.ingredient_id as string;

    await ing_service.favorite(user.id, ingredient_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
    });
  },
);

ingredients_router.delete(
  "/:ingredient_id/favorites",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const ingredient_id = req.params.ingredient_id as string;

    await ing_service.unfavorite(user.id, ingredient_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
    });
  },
);
