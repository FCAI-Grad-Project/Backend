import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  ingredientExample,
  ingredientListExample,
  portionExample,
  alternativesExample,
} from "../components/examples";
import {
  CreateIngredientRequest,
  UpdateIngredientRequest,
  AddAlternativesRequest,
  CreatePortionRequest,
  UpdatePortionRequest,
} from "../components/schemas";

const ingredientsTag = ["Ingredients"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

const ingredientIdParam = z.object({ ingredient_id: z.string() });

registry.registerPath({
  method: "get",
  path: "/api/ingredients",
  tags: ingredientsTag,
  summary: "Search and list ingredients",
  request: {
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "10" }),
      search: z.string().optional().openapi({ example: "chicken" }),
      type: z.string().optional().openapi({ description: "Ingredient type ID" }),
    }),
  },
  responses: {
    200: successResponse("Paginated ingredient list", ingredientListExample),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/ingredients",
  tags: ingredientsTag,
  summary: "Create a new ingredient",
  security: bearer,
  request: body(CreateIngredientRequest),
  responses: {
    201: successResponse("Ingredient created", ingredientExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/ingredients/favorites",
  tags: ingredientsTag,
  summary: "Get user's favorite ingredients",
  security: bearer,
  responses: {
    200: successResponse("Favorite ingredients", [ingredientExample]),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/ingredients/history",
  tags: ingredientsTag,
  summary: "Get ingredients the user has logged before",
  security: bearer,
  responses: {
    200: successResponse("Ingredient history", [ingredientExample]),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/ingredients/barcode/{barcode}",
  tags: ingredientsTag,
  summary: "Look up an ingredient by barcode",
  request: { params: z.object({ barcode: z.string() }) },
  responses: {
    200: successResponse("Ingredient details", ingredientExample),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/ingredients/{ingredient_id}",
  tags: ingredientsTag,
  summary: "Get an ingredient by ID",
  request: { params: ingredientIdParam },
  responses: {
    200: successResponse("Ingredient details", ingredientExample),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/ingredients/{ingredient_id}",
  tags: ingredientsTag,
  summary: "Update an ingredient (owner or admin)",
  security: bearer,
  request: { params: ingredientIdParam, ...body(UpdateIngredientRequest) },
  responses: {
    202: successResponse("Ingredient updated", ingredientExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not ingredient owner or admin"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/ingredients/{ingredient_id}",
  tags: ingredientsTag,
  summary: "Delete an ingredient (owner or admin)",
  security: bearer,
  request: { params: ingredientIdParam },
  responses: {
    202: successResponse("Ingredient deleted", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not ingredient owner or admin"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/ingredients/{ingredient_id}/upload",
  tags: ingredientsTag,
  summary: "Upload ingredient photo (owner or admin)",
  security: bearer,
  request: {
    params: ingredientIdParam,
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
    201: successResponse("Photo uploaded", { image_key: "ingredients/cling0010.jpg" }, 201),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not ingredient owner or admin"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/ingredients/{ingredient_id}/photo",
  tags: ingredientsTag,
  summary: "Delete ingredient photo (owner or admin)",
  security: bearer,
  request: { params: ingredientIdParam },
  responses: {
    202: successResponse("Photo deleted", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Not ingredient owner or admin"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/ingredients/{ingredient_id}/alternatives",
  tags: ingredientsTag,
  summary: "Get ingredient alternatives",
  request: { params: ingredientIdParam },
  responses: {
    200: successResponse("Alternatives list", alternativesExample),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/ingredients/{ingredient_id}/alternatives",
  tags: ingredientsTag,
  summary: "Add ingredient alternatives (admin only)",
  security: bearer,
  request: { params: ingredientIdParam, ...body(AddAlternativesRequest) },
  responses: {
    201: successResponse("Alternatives added", alternativesExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/ingredients/{ingredient_id}/alternatives/{alt_ing_id}",
  tags: ingredientsTag,
  summary: "Remove an ingredient alternative (admin only)",
  security: bearer,
  request: {
    params: z.object({ ingredient_id: z.string(), alt_ing_id: z.string() }),
  },
  responses: {
    202: successResponse("Alternative removed", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Not found"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/ingredients/{ingredient_id}/portions",
  tags: ingredientsTag,
  summary: "List an ingredient's measurable portions (unit -> grams)",
  request: { params: ingredientIdParam },
  responses: {
    200: successResponse("Portions list", [portionExample, { ...portionExample, id: "clportion0002", unit: "cup", gram_weight: 140 }]),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/ingredients/{ingredient_id}/portions",
  tags: ingredientsTag,
  summary: "Add a portion to an ingredient (admin only)",
  security: bearer,
  request: { params: ingredientIdParam, ...body(CreatePortionRequest) },
  responses: {
    201: successResponse("Portion created", portionExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Ingredient not found"),
    409: errorResponse("Unit already exists for this ingredient"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/ingredients/{ingredient_id}/portions/{portion_id}",
  tags: ingredientsTag,
  summary: "Update an ingredient portion (admin only)",
  security: bearer,
  request: {
    params: z.object({ ingredient_id: z.string(), portion_id: z.string() }),
    ...body(UpdatePortionRequest),
  },
  responses: {
    202: successResponse("Portion updated", portionExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Portion not found"),
    409: errorResponse("Unit already exists for this ingredient"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/ingredients/{ingredient_id}/portions/{portion_id}",
  tags: ingredientsTag,
  summary: "Delete an ingredient portion (admin only)",
  security: bearer,
  request: {
    params: z.object({ ingredient_id: z.string(), portion_id: z.string() }),
  },
  responses: {
    202: successResponse("Portion deleted", null, 202),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Portion not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/ingredients/{ingredient_id}/favorites",
  tags: ingredientsTag,
  summary: "Add ingredient to favorites",
  security: bearer,
  request: { params: ingredientIdParam },
  responses: {
    200: successResponse("Added to favorites", null),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/ingredients/{ingredient_id}/favorites",
  tags: ingredientsTag,
  summary: "Remove ingredient from favorites",
  security: bearer,
  request: { params: ingredientIdParam },
  responses: {
    202: successResponse("Removed from favorites", null, 202),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Ingredient not found"),
  },
});
