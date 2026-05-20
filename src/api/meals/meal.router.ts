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
  type CreateTagInput,
  type UpdateMealInput,
  type UpdateTagInput,
} from "../../models/DTOs/meal.types";
import { MealService } from "./meal.service";
import { upload } from "../../middleware/upload.handler";
import logger from "../../utils/logger";
import { adminOrCreator } from "../../middleware/authorization.middleware";
import { db } from "../../lib/db";
import { Role } from "@prisma/client";

const meal_service = new MealService();
export const meal_router: Router = express.Router();

// NOTE: static routes FIRST

meal_router.get("/", optional_auth_middleware, async (req, res) => {
  const {
    page = "1",
    limit = "10",
    search,
    type,
    tag,
    ingredients,
    min_coverage = "0",
  } = req.query as Record<string, string>;
  if (ingredients) {
    const ingredient_list = ingredients
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (ingredient_list.length === 0) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "ingredients must be a non-empty comma-separated list",
      });
    }

    const min_coverage_num = parseFloat(min_coverage);
    if (
      isNaN(min_coverage_num) ||
      min_coverage_num < 0 ||
      min_coverage_num > 1
    ) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "min_coverage must be a number between 0 and 1",
      });
    }
    const result = await meal_service.search_meals_by_ingredients(
      ingredient_list,
      Number(page),
      Number(limit),
      min_coverage_num,
      req.user?.id,
    );

    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  }

  const meals_page = await meal_service.get_meals(
    Number(page),
    Number(limit),
    search,
    type,
    tag,
    req.user?.id,
  );

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: meals_page,
  });
});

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

meal_router.get("/favorites", auth_middleware, async (req: Request, res) => {
  const user_id = req.user!.id;

  const meals = await meal_service.get_users_fav_meals(user_id);
  return sendSuccess({
    res,
    data: meals,
    statusCode: StatusCodes.OK,
  });
});

// TODO work on the history

// meal_router.get("/history", auth_middleware, async (req: Request, res) => {
//   const user_id = req.user!.id;
//   const { page = "1", limit = "10" } = req.query as Record<string, string>;
//
//   const meals = await meal_service.get_uesrs_history_meals(
//     user_id,
//     Number(page),
//     Number(limit),
//   );
//   return sendSuccess({
//     res,
//     statusCode: StatusCodes.OK,
//     data: meals,
//   });
// });

meal_router.get("/tag", async (req, res) => {
  const {
    page = "1",
    limit = "10",
    search,
  } = req.query as Record<string, string>;

  const tags_page = await meal_service.get_tags(
    Number(page),
    Number(limit),
    search,
  );

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: tags_page,
  });
});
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
    const meal_id = req.params.meal_id;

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

meal_router.put(
  "/:meal_id/approve",
  auth_middleware,
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;
    const is_approved = req.body.is_approved;

    if (
      is_approved === undefined ||
      is_approved === null ||
      typeof is_approved !== "boolean"
    ) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: `is_approved field is required`,
      });
    }

    if (user.role !== Role.ADMIN) {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: `only an admin can approve please contact an admin`,
      });
    }

    const meal = await meal_service.approve_meal(meal_id, is_approved);

    return sendSuccess({
      res,
      statusCode: StatusCodes.ACCEPTED,
      message: `meal ${meal_id} edited Successufully`,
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
  async (req: Request, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id as string;
    const note_data = req.body;

    if (!note_data.note || note_data.note === "") {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "`note` is not sent in the body",
      });
    }
    const users_note = await meal_service.create_note(
      user.id,
      meal_id,
      note_data.note.trim(),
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
  adminOrCreator(db.meal, "created_by", "meal_id"),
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
  adminOrCreator(db.meal, "created_by", "meal_id"),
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
