import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  UpdateProfileRequest,
  SetupProfileRequest,
  UpdateGoalsRequest,
  UpdateSettingsRequest,
  WaterSettingsRequest,
  AllergyIdsRequest,
  PreferenceIdsRequest,
} from "../components/schemas";

const usersTag = ["Users"];
const goalsTag = ["Goals"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

// ─── Profile ──────────────────────────────────────────────────────────────

registry.registerPath({
  method: "get",
  path: "/api/users/me",
  tags: usersTag,
  summary: "Get current user profile",
  security: bearer,
  responses: {
    200: successResponse("User profile"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/users/me/profile",
  tags: usersTag,
  summary: "Update profile information",
  security: bearer,
  request: body(UpdateProfileRequest),
  responses: {
    200: successResponse("Profile updated"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/users/me/avatar",
  tags: usersTag,
  summary: "Upload profile avatar",
  security: bearer,
  request: {
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({
            image: z.string().openapi({ type: "string", format: "binary" }),
          }),
        },
      },
    },
  },
  responses: {
    200: successResponse("Avatar uploaded"),
    400: errorResponse("Invalid file"),
    401: errorResponse("Not authenticated"),
  },
});

// ─── Settings ─────────────────────────────────────────────────────────────

registry.registerPath({
  method: "get",
  path: "/api/users/me/settings",
  tags: usersTag,
  summary: "Get notification settings",
  security: bearer,
  responses: {
    200: successResponse("User settings"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/users/me/settings",
  tags: usersTag,
  summary: "Update notification settings",
  security: bearer,
  request: body(UpdateSettingsRequest),
  responses: {
    200: successResponse("Settings updated"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

// ─── Water Settings ───────────────────────────────────────────────────────

registry.registerPath({
  method: "get",
  path: "/api/users/me/water-settings",
  tags: usersTag,
  summary: "Get water intake settings",
  security: bearer,
  responses: {
    200: successResponse("Water settings"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/users/me/water-settings",
  tags: usersTag,
  summary: "Update water intake settings",
  security: bearer,
  request: body(WaterSettingsRequest),
  responses: {
    200: successResponse("Water settings updated"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

// ─── Allergies ────────────────────────────────────────────────────────────

registry.registerPath({
  method: "get",
  path: "/api/users/me/allergies",
  tags: usersTag,
  summary: "Get user allergies",
  security: bearer,
  responses: {
    200: successResponse("List of allergies"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/users/me/allergies",
  tags: usersTag,
  summary: "Add allergies to profile",
  security: bearer,
  request: body(AllergyIdsRequest),
  responses: {
    200: successResponse("Allergies added"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/users/me/allergies/{allergy_id}",
  tags: usersTag,
  summary: "Remove an allergy from profile",
  security: bearer,
  request: {
    params: z.object({ allergy_id: z.string() }),
  },
  responses: {
    200: successResponse("Allergy removed"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Allergy not found"),
  },
});

// ─── Preferences ──────────────────────────────────────────────────────────

registry.registerPath({
  method: "get",
  path: "/api/users/me/preferences",
  tags: usersTag,
  summary: "Get ingredient preferences (dislikes/avoids)",
  security: bearer,
  responses: {
    200: successResponse("List of ingredient preferences"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/users/me/preferences",
  tags: usersTag,
  summary: "Add ingredient preferences",
  security: bearer,
  request: body(PreferenceIdsRequest),
  responses: {
    200: successResponse("Preferences added"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/users/me/preferences/{ingredient_id}",
  tags: usersTag,
  summary: "Remove an ingredient preference",
  security: bearer,
  request: {
    params: z.object({ ingredient_id: z.string() }),
  },
  responses: {
    200: successResponse("Preference removed"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Preference not found"),
  },
});

// ─── Goals ────────────────────────────────────────────────────────────────

registry.registerPath({
  method: "get",
  path: "/api/users/me/goals",
  tags: goalsTag,
  summary: "Get current nutritional goals",
  security: bearer,
  responses: {
    200: successResponse("User goals"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/users/me/goals",
  tags: goalsTag,
  summary: "Manually update nutritional goals",
  security: bearer,
  request: body(UpdateGoalsRequest),
  responses: {
    200: successResponse("Goals updated"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/users/me/goals/recalculate",
  tags: goalsTag,
  summary: "Recalculate goals based on latest profile data",
  security: bearer,
  responses: {
    200: successResponse("Goals recalculated"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/users/me/goals/status",
  tags: goalsTag,
  summary: "Get adaptive goal status (TDEE, adaptation confidence, plateau detection)",
  security: bearer,
  responses: {
    200: successResponse("Goals status"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/users/profile/setup",
  tags: usersTag,
  summary: "Initial profile + goals setup (onboarding)",
  security: bearer,
  request: body(SetupProfileRequest),
  responses: {
    200: successResponse("Profile and goals set up"),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});
