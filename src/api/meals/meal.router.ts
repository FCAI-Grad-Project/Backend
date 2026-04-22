import express, { Router } from "express";

import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { validateRequest } from "../../middleware/validateRequest";
import {
  CreateMealSchema,
  UpdateMealSchema,
  type UpdateMealInput,
} from "../../models/DTOs/meal.types";
import { MealService } from "./meal.service";

const meal_service = new MealService();
export const meal_router: Router = express.Router();

// NOTE: static routes FIRST

meal_router.get("/", async (req, res) => {
  const {
    page = "1",
    limit = "10",
    search,
    type,
    tag,
  } = req.query as Record<string, string>;

  const meals_page = await meal_service.get_meals(
    Number(page),
    Number(limit),
    search,
    type,
    tag,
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
  async (req: AuthRequest, res) => {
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
  "/favorites",
  auth_middleware,
  async (req: AuthRequest, res) => {
    const user_id = req.user!.id;

    const meals = await meal_service.get_users_fav_meals(user_id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: meals,
    });
  },
);

meal_router.get("/:meal_id", async (req, res) => {
  const meal_id = req.params.meal_id;

  const meal = await meal_service.get_meal_by_id(meal_id);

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
});

meal_router.put(
  "/:meal_id",
  auth_middleware,
  validateRequest(UpdateMealSchema),
  async (req: AuthRequest, res) => {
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
  async (req: AuthRequest, res) => {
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

    if (user.role.toLowerCase() !== "admin") {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: `${meal_id} approved Successufully`,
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

meal_router.delete(
  "/:meal_id",
  auth_middleware,
  async (req: AuthRequest, res) => {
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
  },
);

// Favorites endpoint
meal_router.post(
  "/:meal_id/favorites",
  auth_middleware,
  async (req: AuthRequest, res) => {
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
  async (req: AuthRequest, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id;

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
  async (req: AuthRequest, res) => {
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
  async (req: AuthRequest, res) => {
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
      note_data.note,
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
  async (req: AuthRequest, res) => {
    const user = req.user!;
    const meal_id = req.params.meal_id;

    const notes = await meal_service.delete_notes(user.id, meal_id);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: notes,
    });
  },
);
