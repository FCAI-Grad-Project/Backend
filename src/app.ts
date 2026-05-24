import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { health_check_router } from "./api/health/router";
import { api_limiter } from "./middleware/rateLimiter.ts";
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
import { mealplans_router } from "./api/mealplans/mealplans.router.ts";

const app: Express = express();

app.set("trust proxy", 1);

// Middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({ origin: env.server.cors_origin, credentials: true }));
app.use(helmet());
app.use(api_limiter);

// Request logging
app.use(requestLogger);

// Routes
app.use("/api/health", health_check_router);
app.use("/api/auth", auth_router);
app.use("/api/users", userRouter);
app.use("/api/users", goalRouter);
app.use("/api/meals", meal_router);
app.use("/api/ingredients", ingredients_router);
app.use("/api/logs", daily_log);
app.use("/api/admin", admin_router);
app.use("/api/analytics", analytics_router);
app.use("/api/devices", devices_router);
app.use("/api/meal-plans", mealplans_router);

// Error handlers
app.use(errorHandler);

export { app };
