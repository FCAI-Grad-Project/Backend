import "./openapi/setup"; // must be first — patches Zod before any schema import
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { health_check_router } from "./api/health/router";
import { api_limiter, auth_limiter } from "./middleware/rateLimiter.ts";
import requestLogger from "./middleware/requestLogger";
import { env } from "./config/env";
import { auth_router } from "./api/auth/auth.router.ts";
import errorHandler from "./middleware/errorHandler.ts";
import { userRouter } from "./api/user/user.router.ts";
import { meal_router } from "./api/meals/meal.router.ts";
import { ingredients_router } from "./api/ingredients/ingredients.router.ts";
import { goalRouter } from "./api/goals/goal.router.ts";
import { daily_log } from "./api/dailylog/log.router.ts";
import { admin_router } from "./api/admin/admin.router.ts";
import { analytics_router } from "./api/analytics/analytics.router.ts";
import { devices_router } from "./api/devices/devices.router.ts";
import { internal_devices_router } from "./api/devices/internalDevices.router.ts";
import { chat_router } from "./api/chat/chat.router.ts";
import { mealplans_router } from "./api/mealplans/mealplans.router.ts";
import { detectionRouter } from "./api/detection/detection.router.ts";
import { recipes_router } from "./api/recipes/recipes.router";

const app: Express = express();

app.set("trust proxy", 1);

// Middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({ origin: env.server.cors_origin, credentials: true }));
app.use(helmet());

// Request logging
app.use(requestLogger);

// Routes
app.use("/api/health", api_limiter, health_check_router);
app.use("/api/auth", auth_limiter, auth_router);
app.use("/api/users", api_limiter, userRouter);
app.use("/api/users", api_limiter, goalRouter);
app.use("/api/meals", api_limiter, meal_router);
app.use("/api/meal-plan", api_limiter, mealplans_router);
app.use("/api/ingredients", api_limiter, ingredients_router);
app.use("/api/logs", api_limiter, daily_log);
app.use("/api/admin", api_limiter, admin_router);
app.use("/api/analytics", api_limiter, analytics_router);
app.use("/api/devices", api_limiter, devices_router);
app.use("/api/chat", api_limiter, chat_router);
app.use("/api/detection", api_limiter, detectionRouter);
app.use("/api/recipes", api_limiter, recipes_router);
app.use("/api/internal/devices", internal_devices_router);
app.use("/api/recipes", api_limiter, recipes_router);

// OpenAPI docs (non-production only)
if (env.server.env_type !== "production") {
  const { openApiSpec } = await import("./openapi/spec");
  const swaggerUi = await import("swagger-ui-express");
  app.use(
    "/api/docs",
    swaggerUi.default.serve,
    swaggerUi.default.setup(openApiSpec),
  );
  app.get("/api/docs.json", (_req, res) => res.json(openApiSpec));
}

// Error handlers
app.use(errorHandler);

export { app };
