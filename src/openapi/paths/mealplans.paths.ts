import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  mealPlanExample,
  mealPlanListExample,
  planMealEntryExample,
  mealSuggestionsExample,
} from "../components/examples";
import {
  CreateMealPlanRequest,
  UpdateMealPlanRequest,
  AddMealToPlanRequest,
  UpdatePlanMealRequest,
} from "../components/schemas";

const tag = ["Meal Plans"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

const planIdParam = z.object({ planId: z.string().openapi({ example: "clxxxxx" }) });
const entryParam = z.object({
  planId: z.string().openapi({ example: "clxxxxx" }),
  entryId: z.string().openapi({ example: "clyyyyy" }),
});

// --- Plan CRUD ----------------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/meal-plan",
  tags: tag,
  summary: "Create a meal plan",
  security: bearer,
  request: body(CreateMealPlanRequest),
  responses: {
    201: successResponse("Meal plan created", mealPlanExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meal-plan",
  tags: tag,
  summary: "List authenticated user's meal plans",
  security: bearer,
  request: {
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "10" }),
    }),
  },
  responses: {
    200: successResponse("Paginated meal plan list", mealPlanListExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meal-plan/{planId}",
  tags: tag,
  summary: "Get a meal plan with its entries",
  security: bearer,
  request: { params: planIdParam },
  responses: {
    200: successResponse("Meal plan detail", mealPlanExample),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Plan not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/meal-plan/{planId}",
  tags: tag,
  summary: "Update a meal plan",
  security: bearer,
  request: { params: planIdParam, ...body(UpdateMealPlanRequest) },
  responses: {
    200: successResponse("Meal plan updated", mealPlanExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not plan owner"),
    404: errorResponse("Plan not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meal-plan/{planId}",
  tags: tag,
  summary: "Delete a meal plan",
  security: bearer,
  request: { params: planIdParam },
  responses: {
    200: successResponse("Meal plan deleted", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not plan owner"),
    404: errorResponse("Plan not found"),
  },
});

// --- Meal Entries -------------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/meal-plan/{planId}/meals",
  tags: tag,
  summary: "Add a meal entry to a plan",
  security: bearer,
  request: { params: planIdParam, ...body(AddMealToPlanRequest) },
  responses: {
    201: successResponse("Meal entry added", planMealEntryExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not plan owner"),
    404: errorResponse("Plan or meal not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/meal-plan/{planId}/meals/{entryId}",
  tags: tag,
  summary: "Update a meal entry in a plan",
  security: bearer,
  request: { params: entryParam, ...body(UpdatePlanMealRequest) },
  responses: {
    200: successResponse("Meal entry updated", planMealEntryExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not plan owner"),
    404: errorResponse("Entry not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meal-plan/{planId}/meals/{entryId}",
  tags: tag,
  summary: "Remove a meal entry from a plan",
  security: bearer,
  request: { params: entryParam },
  responses: {
    200: successResponse("Entry removed", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not plan owner"),
    404: errorResponse("Entry not found"),
  },
});

// --- Suggestions --------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/meal-plan/{planId}/suggest",
  tags: tag,
  summary: "Get meal suggestions for a plan",
  description: "Returns candidate meals per unfilled meal slot based on the user's allergies, preferences, and macro targets.",
  security: bearer,
  request: { params: planIdParam },
  responses: {
    200: successResponse("Meal suggestions grouped by date and meal type", mealSuggestionsExample),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Plan not found"),
  },
});
