import express, { type Request, Router } from "express";

import {
  auth_middleware,
  optional_auth_middleware,
} from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { validateRequest } from "../../middleware/validateRequest";
import {
  CreateMealSchema,
  CreateTagSchema,
  UpdateMealSchema,
  UpdateTagSchema,
  MealSearchQuerySchema,
  MealNoteSchema,
  TagSearchQuerySchema,
  type MealSearchQueryType,
  type TagSearchQueryType,
  type CreateTagInput,
  type UpdateMealInput,
  type UpdateTagInput,
} from "../../models/DTOs/meal.types";
import {
  PaginationSchema,
  type PaginationType,
} from "../../models/DTOs/shared.types";
import { MealService } from "./meal.service";
import { PrismaMealRepository } from "../../repositories/prisma/PrismaMealRepository";
import { S3StorageService } from "../../lib/s3.adapter";
import { mealApprovalPublisher } from "../../queues";
import { upload } from "../../middleware/upload.handler";
import logger from "../../utils/logger";
import { adminOrCreator } from "../../middleware/authorization.middleware";
import { db } from "../../lib/db";
import { Role } from "../../models/enums";
import { env } from "../../config/env";

const meal_repo = new PrismaMealRepository(db);
const meal_service = new MealService(
  meal_repo,
  new S3StorageService(),
  mealApprovalPublisher,
);
export const meal_router: Router = express.Router();

// NOTE: static routes FIRST

if (env.server.env_type !== "production") {
  meal_router.post(
    "/debug/request-approval/:meal_id",
    auth_middleware,
    async (req: Request, res) => {
      const meal_id = req.params.meal_id as string;
      const request = await meal_service.debug_request_public(
        meal_id,
        req.user!.id,
      );
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "Meal published to approval queue (PENDING_AUTO)",
        data: request,
      });
    },
  );
}

meal_router.get(
  "/",
  optional_auth_middleware,
  validateRequest(MealSearchQuerySchema, "query"),
  async (req: Request, res) => {
    const { page, limit, search, type, tag, ingredients, min_coverage } = req
      .parsed.query as MealSearchQueryType;

    if (ingredients !== undefined) {
      if (ingredients.length === 0) {
        return sendError({
          res,
          statusCode: StatusCodes.BAD_REQUEST,
          message: "ingredients must be a non-empty comma-separated list",
        });
      }
      const result = await meal_service.search_meals_by_ingredients(
        ingredients,
        page,
        limit,
        min_coverage,
        req.user?.id,
      );
      return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
    }

    const meals_page = await meal_service.get_meals(
      page,
      limit,
      search,
      type,
      tag,
      req.user?.id,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: meals_page });
  },
);

meal_router.post(
  "/",
  auth_middleware,
  validateRequest(CreateMealSchema),
  async (req: Request, res) => {
    const user = req.user!;
    const data = req.body;
    // check on the user if admin verified if user check his request
    const meal = await meal_service.create_meal(data, user.id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: meal,
    });
  },
);

meal_router.get(
  "/mine",
  auth_middleware,
  validateRequest(PaginationSchema, "query"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { page, limit } = req.parsed.query as PaginationType;

    const meals = await meal_service.get_users_custom_meals(
      user_id,
      page,
      limit,
    );
    return sendSuccess({
      res,
      data: meals,
      statusCode: StatusCodes.OK,
    });
  },
);

meal_router.get("/favorites", auth_middleware, async (req: Request, res) => {
  const user_id = req.user!.id;

  const meals = await meal_service.get_users_fav_meals(user_id);
  return sendSuccess({
    res,
    data: meals,
    statusCode: StatusCodes.OK,
  });
});

meal_router.get(
  "/history",
  auth_middleware,
  validateRequest(PaginationSchema, "query"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { page, limit } = req.parsed.query as PaginationType;

    const meals = await meal_service.get_users_history_meals(
      user_id,
      page,
      limit,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: meals,
    });
  },
);

meal_router.get(
  "/tag",
  validateRequest(TagSearchQuerySchema, "query"),
  async (req, res) => {
    const { page, limit, search } = req.parsed.query as TagSearchQueryType;

    const tags_page = await meal_service.get_tags(page, limit, search);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: tags_page,
    });
  },
);
meal_router.get("/tag/:tag_id", async (req, res) => {
  const tag_id = req.params.tag_id as string;

  const tag = await meal_service.get_tag(tag_id);

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: tag,
  });
});

meal_router.post(
  "/tag",
  auth_middleware,
  validateRequest(CreateTagSchema),
  async (req: Request, res) => {
    const user = req.user!;
    const data: CreateTagInput = req.body;

    if (user.role.toLowerCase() !== "admin") {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
      });
    }
    const created_tag = await meal_service.create_tag(data);
    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: created_tag,
    });
  },
);

meal_router.put(
  "/tag/:tag_id",
  auth_middleware,
  validateRequest(UpdateTagSchema),
  async (req: Request, res) => {
    const user = req.user!;
    const tag_id = req.params.tag_id as string;
    const data: UpdateTagInput = req.body;

    if (user.role !== Role.ADMIN) {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
      });
    }
    const tag = await meal_service.update_tag(tag_id, data);
    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: "Tag updated Successufully",
      data: tag,
    });
  },
);

meal_router.delete(
  "/tag/:tag_id",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const tag_id = req.params.tag_id as string;

    if (user.role !== Role.ADMIN) {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
      });
    }
    await meal_service.delete_tag(tag_id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: "Tag deleted Successufully",
    });
  },
);

meal_router.get(
  "/:meal_id",
  optional_auth_middleware,
  async (req: Request, res) => {
    const meal_id = req.params.meal_id! as string;

    const meal = await meal_service.get_meal_by_id(
      meal_id,
      req.user?.id,
      req.user?.role,
    );

    if (!meal) {
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "Meal not found",
      });
    }
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: meal,
    });
  },
);

meal_router.post(
  "/:meal_id/request-public",
  auth_middleware,
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const meal_id = req.params.meal_id as string;

    const meal = await meal_service.request_public(meal_id, user_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Public request submitted",
      data: meal,
    });
  },
);

meal_router.put(
  "/:meal_id",
  auth_middleware,
  validateRequest(UpdateMealSchema),
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;
    const meal_data = req.body as UpdateMealInput;

    const meal = await meal_service.update_meal(meal_data, meal_id, user.id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: meal,
    });
  },
);

meal_router.delete("/:meal_id", auth_middleware, async (req: Request, res) => {
  const user = req.user!;
  const meal_id = req.params.meal_id;

  if (!meal_id || Array.isArray(meal_id)) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "Invalid meal ID",
    });
  }

  // check user
  await meal_service.delete_meal(user.id, meal_id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.ACCEPTED,
    message: "Meal Deleted Successufully",
  });
});

// Favorites endpoint
meal_router.post(
  "/:meal_id/favorites",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;

    await meal_service.favorite(user.id, meal_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
    });
  },
);

meal_router.delete(
  "/:meal_id/favorites",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;

    await meal_service.unfavorite(user.id, meal_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
    });
  },
);

// Notes endpoint
meal_router.get(
  "/:meal_id/notes",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;

    const notes = await meal_service.get_notes(user.id, meal_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: notes,
    });
  },
);

meal_router.put(
  "/:meal_id/notes",
  auth_middleware,
  validateRequest(MealNoteSchema),
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;
    const { note } = req.body;

    const users_note = await meal_service.create_note(
      user.id,
      meal_id,
      note.trim(),
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      data: users_note,
    });
  },
);

meal_router.delete(
  "/:meal_id/notes",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;

    const notes = await meal_service.delete_notes(user.id, meal_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: notes,
    });
  },
);

meal_router.post(
  "/:meal_id/photo",
  auth_middleware,
  adminOrCreator((id) => meal_repo.getOwnerId(id), "meal_id"),
  upload.single("file"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const meal_id = req.params.meal_id as string;
    const image = req.file;

    if (!image) {
      logger.debug(`Note meal image not uploaded`);
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "image has not been uploaded",
      });
    }

    const meal = await meal_service.upload_meal_image(
      meal_id,
      user_id,
      req.file,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      message: "image uploaded successufully",
      data: meal,
    });
  },
);

meal_router.delete(
  "/:meal_id/photo",
  auth_middleware,
  adminOrCreator((id) => meal_repo.getOwnerId(id), "meal_id"),
  async (req: Request, res) => {
    const meal_id = req.params.meal_id as string;

    const meal = await meal_service.delete_meal_image(meal_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: "image deleted successufully",
      data: meal,
    });
  },
);
