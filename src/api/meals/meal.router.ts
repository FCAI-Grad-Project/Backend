import express, { Router } from "express";

import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";
import { sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { db } from "../../lib/db";

export const meal_router: Router = express.Router();

// NOTE: static routes FIRST

meal_router.get("/", async (req, res) => {
  const { page, limit, search, type, tag } = req.params;

  const meals_page = await meal_service.get_meals(
    page,
    limit,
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

meal_router.post("/", auth_middleware, async (req, res) => {});

meal_router.get("/favorites", auth_middleware, async (req, res) => {});

meal_router.get("/:meal_id", async (req, res) => {});

meal_router.put("/:meal_id", auth_middleware, async (req, res) => {});

meal_router.delete("/:meal_id", auth_middleware, async (req, res) => {});

// Favorites endpoint
meal_router.post(
  "/:meal_id/favorites",
  auth_middleware,
  async (req, res) => {},
);

meal_router.delete(
  "/:meal_id/favorites",
  auth_middleware,
  async (req, res) => {},
);

// Notes endpoint
meal_router.get("/:meal_id/notes", auth_middleware, async (req, res) => {});

meal_router.put("/:meal_id/notes", auth_middleware, async (req, res) => {});

meal_router.delete("/:meal_id/notes", auth_middleware, async (req, res) => {});
