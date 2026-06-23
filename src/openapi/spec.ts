import { registry } from "./setup";
import { OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";

// Side-effect imports: register components and paths into the registry
import "./components/security";
import "./components/responses";
import "./components/schemas";
import "./paths/health.paths";
import "./paths/auth.paths";
import "./paths/users.paths";
import "./paths/meals.paths";
import "./paths/ingredients.paths";
import "./paths/logs.paths";
import "./paths/analytics.paths";
import "./paths/devices.paths";
import "./paths/chat.paths";
import "./paths/admin.paths";
import "./paths/mealplans.paths";
import "./paths/detection.paths";

const generator = new OpenApiGeneratorV3(registry.definitions);

export const openApiSpec = generator.generateDocument({
  openapi: "3.0.0",
  info: {
    title: "FitEbite API",
    version: "1.0.0",
    description: [
      "Health and fitness tracking API for the FitEbite app.",
      "",
      "**Authentication**: Most endpoints require a JWT Bearer token.",
      "Obtain one via `POST /api/auth/login` then click the **Authorize** button.",
      "",
      "**WebSocket (Chat)**: Connect to `ws://<host>` with the HTTP `Authorization: Bearer <token>` header",
      "to send and receive real-time chat messages.",
    ].join("\n"),
    contact: { name: "FitEbite Team" },
  },
  servers: [{ url: "/", description: "Current server" }],
  tags: [
    { name: "Health", description: "Service health checks" },
    { name: "Auth", description: "Authentication and authorization" },
    { name: "Users", description: "User profile, settings, allergies, and preferences" },
    { name: "Goals", description: "Nutritional goals and adaptive tracking" },
    { name: "Meals", description: "Meal catalog — create, search, and manage meals" },
    { name: "Meal Tags", description: "Meal classification tags" },
    { name: "Ingredients", description: "Ingredient catalog — nutritional data and alternatives" },
    { name: "Daily Logs", description: "Daily food, water, and body measurement logging" },
    { name: "Analytics", description: "User nutrition and progress statistics" },
    { name: "Devices", description: "Push notification device token management" },
    { name: "Chat", description: "AI-powered nutrition chatbot (REST + WebSocket)" },
    { name: "Admin", description: "Admin-only platform management endpoints" },
    { name: "Meal Plans", description: "User meal plans and per-slot meal suggestions" },
    { name: "Food Detection", description: "AI-powered food image detection" },
  ],
});
