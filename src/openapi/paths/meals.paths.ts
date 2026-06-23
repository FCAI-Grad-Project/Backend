import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  mealExample,
  mealListExample,
  tagExample,
  mealNoteExample,
} from "../components/examples";
import {
  CreateMealRequest,
  UpdateMealRequest,
  CreateTagRequest,
  UpdateTagRequest,
  MealNoteRequest,
} from "../components/schemas";

const mealsTag = ["Meals"];
const tagsTag = ["Meal Tags"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

const mealIdParam = z.object({ meal_id: z.string().openapi({ example: "clxxxxx" }) });
const tagIdParam = z.object({ tag_id: z.string() });

// --- Meal Search & CRUD ---------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/meals",
  tags: mealsTag,
  summary: "Search and list meals",
  description: "Public meals are visible without auth. Authenticated users also see their own private meals.",
  request: {
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "10" }),
      search: z.string().optional().openapi({ example: "chicken" }),
      type: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]).optional(),
      tag: z.string().optional().openapi({ description: "Tag ID to filter by" }),
      ingredients: z.string().optional().openapi({ description: "Comma-separated ingredient IDs" }),
      min_coverage: z.string().optional().openapi({ example: "0.5", description: "Minimum ingredient coverage (0-1)" }),
    }),
  },
  responses: {
    200: successResponse("Paginated meal list", mealListExample),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/meals",
  tags: mealsTag,
  summary: "Create a new meal",
  security: bearer,
  request: body(CreateMealRequest),
  responses: {
    201: successResponse("Meal created", mealExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meals/favorites",
  tags: mealsTag,
  summary: "Get authenticated user's favorite meals",
  security: bearer,
  responses: {
    200: successResponse("Favorite meals list", [mealExample]),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meals/history",
  tags: mealsTag,
  summary: "Get meals the user has logged before",
  security: bearer,
  responses: {
    200: successResponse("Meal history list", [mealExample]),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meals/mine",
  tags: mealsTag,
  summary: "Get meals created by the authenticated user",
  security: bearer,
  request: {
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "10" }),
    }),
  },
  responses: {
    200: successResponse("Paginated list of the user's own meals", mealListExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meals/{meal_id}",
  tags: mealsTag,
  summary: "Get a single meal by ID",
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Meal details", mealExample),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/meals/{meal_id}",
  tags: mealsTag,
  summary: "Update a meal",
  security: bearer,
  request: { params: mealIdParam, ...body(UpdateMealRequest) },
  responses: {
    202: successResponse("Meal updated", mealExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not meal owner or admin"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meals/{meal_id}",
  tags: mealsTag,
  summary: "Delete a meal",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    202: successResponse("Meal deleted", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not meal owner or admin"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/meals/{meal_id}/request-public",
  tags: mealsTag,
  summary: "Submit meal for public approval",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Approval request submitted", mealExample),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Meal not found"),
  },
});

// --- Favorites ------------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/meals/{meal_id}/favorites",
  tags: mealsTag,
  summary: "Add meal to favorites",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Added to favorites", null),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meals/{meal_id}/favorites",
  tags: mealsTag,
  summary: "Remove meal from favorites",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    202: successResponse("Removed from favorites", null, 202),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Meal not found"),
  },
});

// --- Notes ----------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/meals/{meal_id}/notes",
  tags: mealsTag,
  summary: "Get user's personal note on a meal",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Meal note", mealNoteExample),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Note not found"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/meals/{meal_id}/notes",
  tags: mealsTag,
  summary: "Set or update personal note on a meal",
  security: bearer,
  request: { params: mealIdParam, ...body(MealNoteRequest) },
  responses: {
    202: successResponse("Note saved", mealNoteExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meals/{meal_id}/notes",
  tags: mealsTag,
  summary: "Delete personal note on a meal",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Note deleted", null),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Note not found"),
  },
});

// --- Photos ---------------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/meals/{meal_id}/photo",
  tags: mealsTag,
  summary: "Upload meal photo (owner or admin)",
  security: bearer,
  request: {
    params: mealIdParam,
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({
            file: z.string().openapi({ type: "string", format: "binary" }),
          }),
        },
      },
    },
  },
  responses: {
    201: successResponse("Photo uploaded", { image_key: "meals/clmeal0001.jpg" }, 201),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not meal owner or admin"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meals/{meal_id}/photo",
  tags: mealsTag,
  summary: "Delete meal photo (owner or admin)",
  security: bearer,
  request: { params: mealIdParam },
  responses: {
    202: successResponse("Photo deleted", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not meal owner or admin"),
    404: errorResponse("Meal not found"),
  },
});

// --- Tags -----------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/meals/tag",
  tags: tagsTag,
  summary: "List all meal tags",
  responses: {
    200: successResponse("Tag list", [tagExample]),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/meals/tag",
  tags: tagsTag,
  summary: "Create a new meal tag (admin only)",
  security: bearer,
  request: body(CreateTagRequest),
  responses: {
    201: successResponse("Tag created", tagExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/meals/tag/{tag_id}",
  tags: tagsTag,
  summary: "Get a single meal tag",
  request: { params: tagIdParam },
  responses: {
    200: successResponse("Tag details", tagExample),
    404: errorResponse("Tag not found"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/meals/tag/{tag_id}",
  tags: tagsTag,
  summary: "Update a meal tag (admin only)",
  security: bearer,
  request: { params: tagIdParam, ...body(UpdateTagRequest) },
  responses: {
    202: successResponse("Tag updated", tagExample, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Tag not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/meals/tag/{tag_id}",
  tags: tagsTag,
  summary: "Delete a meal tag (admin only)",
  security: bearer,
  request: { params: tagIdParam },
  responses: {
    202: successResponse("Tag deleted", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Tag not found"),
  },
});
