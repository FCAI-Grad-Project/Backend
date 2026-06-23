import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  dailyLogExample,
  dailyLogListExample,
  mealEntryExample,
  ingredientEntryExample,
  bodyMeasurementExample,
  bodyMeasurementListExample,
  waterExample,
} from "../components/examples";
import {
  AddMealEntryRequest,
  UpdateMealEntryRequest,
  AddIngredientEntryRequest,
  UpdateIngredientEntryRequest,
  BodyMeasurementsRequest,
  WaterRequest,
} from "../components/schemas";

const logsTag = ["Daily Logs"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

const dateParam = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ example: "2025-06-04" }),
});

const dateEntryParam = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ example: "2025-06-04" }),
  entryId: z.string().cuid(),
});

const listQuery = z.object({
  page: z.string().optional().openapi({ example: "1" }),
  limit: z.string().optional().openapi({ example: "30" }),
  from: z.string().optional().openapi({ example: "2025-05-01" }),
  to: z.string().optional().openapi({ example: "2025-06-04" }),
});

// --- Log Summary ----------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/logs",
  tags: logsTag,
  summary: "List daily log summaries with pagination",
  security: bearer,
  request: { query: listQuery },
  responses: {
    200: successResponse("Paginated log list", dailyLogListExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/logs/body",
  tags: logsTag,
  summary: "List body measurement entries",
  security: bearer,
  request: { query: listQuery },
  responses: {
    200: successResponse("Paginated body measurements", bodyMeasurementListExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/logs/{date}",
  tags: logsTag,
  summary: "Get full daily log for a specific date",
  security: bearer,
  request: { params: dateParam },
  responses: {
    200: successResponse("Daily log details", dailyLogExample),
    400: errorResponse("Invalid date format"),
    401: errorResponse("Not authenticated"),
  },
});

// --- Meal Entries ---------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/logs/{date}/meals",
  tags: logsTag,
  summary: "Log a meal entry for a date",
  security: bearer,
  request: { params: dateParam, ...body(AddMealEntryRequest) },
  responses: {
    202: successResponse("Meal entry added", mealEntryExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/logs/{date}/meals/{entryId}",
  tags: logsTag,
  summary: "Update a meal log entry",
  security: bearer,
  request: { params: dateEntryParam, ...body(UpdateMealEntryRequest) },
  responses: {
    202: successResponse("Meal entry updated", mealEntryExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Entry not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/logs/{date}/meals/{entryId}",
  tags: logsTag,
  summary: "Delete a meal log entry",
  security: bearer,
  request: { params: dateEntryParam },
  responses: {
    202: successResponse("Meal entry deleted", null, 202),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Entry not found"),
  },
});

// --- Ingredient Entries ---------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/logs/{date}/ingredients",
  tags: logsTag,
  summary: "Log a raw ingredient entry for a date",
  security: bearer,
  request: { params: dateParam, ...body(AddIngredientEntryRequest) },
  responses: {
    202: successResponse("Ingredient entry added", ingredientEntryExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Ingredient not found"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/logs/{date}/ingredients/{entryId}",
  tags: logsTag,
  summary: "Update an ingredient log entry",
  security: bearer,
  request: { params: dateEntryParam, ...body(UpdateIngredientEntryRequest) },
  responses: {
    202: successResponse("Ingredient entry updated", ingredientEntryExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Entry not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/logs/{date}/ingredients/{entryId}",
  tags: logsTag,
  summary: "Delete an ingredient log entry",
  security: bearer,
  request: { params: dateEntryParam },
  responses: {
    202: successResponse("Ingredient entry deleted", null, 202),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Entry not found"),
  },
});

// --- Body Measurements ----------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/logs/{date}/body",
  tags: logsTag,
  summary: "Log body measurements for a date",
  security: bearer,
  request: { params: dateParam, ...body(BodyMeasurementsRequest) },
  responses: {
    202: successResponse("Body measurements logged", bodyMeasurementExample, 202),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/logs/{date}/body/{entryId}",
  tags: logsTag,
  summary: "Update a body measurement entry",
  security: bearer,
  request: { params: dateEntryParam, ...body(BodyMeasurementsRequest) },
  responses: {
    200: successResponse("Body measurement updated", bodyMeasurementExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Entry not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/logs/{date}/body/{entryId}",
  tags: logsTag,
  summary: "Delete a body measurement entry",
  security: bearer,
  request: { params: dateEntryParam },
  responses: {
    200: successResponse("Body measurement deleted", null),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Entry not found"),
  },
});

// --- Water ----------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/logs/{date}/water",
  tags: logsTag,
  summary: "Get water intake for a date",
  security: bearer,
  request: { params: dateParam },
  responses: {
    200: successResponse("Water intake data", waterExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/logs/{date}/water",
  tags: logsTag,
  summary: "Add water intake for a date",
  security: bearer,
  request: { params: dateParam, ...body(WaterRequest) },
  responses: {
    200: successResponse("Water intake logged", waterExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/logs/{date}/water",
  tags: logsTag,
  summary: "Remove water intake entry",
  security: bearer,
  request: { params: dateParam, ...body(WaterRequest) },
  responses: {
    200: successResponse("Water entry deleted", waterExample),
    401: errorResponse("Not authenticated"),
  },
});

// --- Photos (work in progress — not yet implemented) ----------------------

registry.registerPath({
  method: "post",
  path: "/api/logs/{date}/photo",
  tags: logsTag,
  summary: "Upload a meal photo for AI detection (WIP — not implemented)",
  description: "Planned endpoint. Currently returns 501 Not Implemented.",
  security: bearer,
  request: {
    params: dateParam,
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
    501: errorResponse("Not implemented yet"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/logs/{date}/photo/{entryId}",
  tags: logsTag,
  summary: "Update a log photo entry (WIP — not implemented)",
  description: "Planned endpoint. Currently returns 501 Not Implemented.",
  security: bearer,
  request: { params: dateEntryParam },
  responses: {
    501: errorResponse("Not implemented yet"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/logs/{date}/photo/{entryId}",
  tags: logsTag,
  summary: "Delete a log photo entry (WIP — not implemented)",
  description: "Planned endpoint. Currently returns 501 Not Implemented.",
  security: bearer,
  request: { params: dateEntryParam },
  responses: {
    501: errorResponse("Not implemented yet"),
    401: errorResponse("Not authenticated"),
  },
});
