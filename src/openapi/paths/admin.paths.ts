import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  adminStatsExample,
  adminUserListExample,
  adminUserDetailExample,
  adminUserStatsExample,
  sessionListExample,
  ingredientTypeExample,
  allergyCatalogExample,
  mealReportListExample,
  aiReportListExample,
  auditLogListExample,
  emailHistoryListExample,
  userGrowthExample,
  mealDistributionExample,
  dailyActiveExample,
  publicMealsAnalyticsExample,
  recentActivityExample,
  topReportedMealsExample,
  broadcastResultExample,
  mealExample,
  mealListExample,
} from "../components/examples";

const adminTag = ["Admin"];
const bearer = [{ bearerAuth: [] }];

const adminSecurity = bearer;

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

const paginationQuery = z.object({
  page: z.string().optional().openapi({ example: "1" }),
  limit: z.string().optional().openapi({ example: "10" }),
  search: z.string().optional(),
});

const userIdParam = z.object({ user_id: z.string() });
const mealIdParam = z.object({ meal_id: z.string() });
const idParam = z.object({ id: z.string() });

// --- Stats ----------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/stats",
  tags: adminTag,
  summary: "Platform-wide stats (admin)",
  security: adminSecurity,
  responses: {
    200: successResponse("Platform statistics", adminStatsExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

// --- Users ----------------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/admin/users",
  tags: adminTag,
  summary: "Create a user account (admin)",
  security: adminSecurity,
  request: body(z.object({
    email: z.string().email(),
    name: z.string().min(1),
    role: z.enum(["ADMIN", "USER"]).optional(),
    password: z.string().min(8),
  })),
  responses: {
    201: successResponse("User created", {
      id: "clnewuser0001",
      email: "newuser@example.com",
      role: "USER",
      account_status: "ACTIVE",
    }, 201),
    400: errorResponse("Validation error or email already in use"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/users",
  tags: adminTag,
  summary: "List all users",
  security: adminSecurity,
  request: {
    query: paginationQuery.extend({
      role: z.enum(["ADMIN", "USER"]).optional(),
      status: z.enum(["ACTIVE", "BANNED", "PENDING"]).optional(),
    }),
  },
  responses: {
    200: successResponse("Paginated user list", adminUserListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/users/{user_id}",
  tags: adminTag,
  summary: "Get user details",
  security: adminSecurity,
  request: { params: userIdParam },
  responses: {
    200: successResponse("User details", adminUserDetailExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("User not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/users/{user_id}/status",
  tags: adminTag,
  summary: "Update user account status",
  security: adminSecurity,
  request: {
    params: userIdParam,
    ...body(z.object({ status: z.enum(["ACTIVE", "BANNED", "PENDING"]) })),
  },
  responses: {
    200: successResponse("Status updated", { id: "clh7x9a2k0000xyz1abcd2efg", account_status: "SUSPENDED" }),
    400: errorResponse("Invalid status"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("User not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/users/{user_id}/role",
  tags: adminTag,
  summary: "Update user role",
  security: adminSecurity,
  request: {
    params: userIdParam,
    ...body(z.object({ role: z.enum(["ADMIN", "USER"]) })),
  },
  responses: {
    200: successResponse("Role updated", { id: "clh7x9a2k0000xyz1abcd2efg", role: "ADMIN" }),
    400: errorResponse("Invalid role"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("User not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/admin/users/{user_id}",
  tags: adminTag,
  summary: "Delete a user account",
  security: adminSecurity,
  request: { params: userIdParam },
  responses: {
    200: successResponse("User deleted", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("User not found"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/users/{user_id}/sessions",
  tags: adminTag,
  summary: "Get active sessions for a user",
  security: adminSecurity,
  request: { params: userIdParam },
  responses: {
    200: successResponse("User sessions", sessionListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/admin/users/{user_id}/sessions",
  tags: adminTag,
  summary: "Revoke all sessions for a user",
  security: adminSecurity,
  request: { params: userIdParam },
  responses: {
    200: successResponse("Sessions revoked", { revoked: 3 }),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/users/{user_id}/stats",
  tags: adminTag,
  summary: "Get stats for a specific user",
  security: adminSecurity,
  request: { params: userIdParam },
  responses: {
    200: successResponse("User stats", adminUserStatsExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/users/{user_id}/reports",
  tags: adminTag,
  summary: "Get meal reports submitted by a user",
  security: adminSecurity,
  request: {
    params: userIdParam,
    query: z.object({ page: z.string().optional(), limit: z.string().optional() }),
  },
  responses: {
    200: successResponse("User meal reports", mealReportListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/users/{user_id}/ai-reports",
  tags: adminTag,
  summary: "Get AI interaction reports submitted by a user",
  security: adminSecurity,
  request: {
    params: userIdParam,
    query: z.object({ page: z.string().optional(), limit: z.string().optional() }),
  },
  responses: {
    200: successResponse("User AI reports", aiReportListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

// --- Meals ----------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/meals",
  tags: adminTag,
  summary: "List all meals with admin filters",
  security: adminSecurity,
  request: {
    query: paginationQuery.extend({
      type: z.string().optional(),
      is_approved: z.string().optional().openapi({ description: "true or false" }),
      is_public: z.string().optional(),
      is_public_requested: z.string().optional(),
    }),
  },
  responses: {
    200: successResponse("Paginated meals", mealListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/meals/pending",
  tags: adminTag,
  summary: "List meals pending public approval",
  security: adminSecurity,
  request: {
    query: z.object({ page: z.string().optional(), limit: z.string().optional() }),
  },
  responses: {
    200: successResponse("Pending meals", mealListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/meals/{meal_id}",
  tags: adminTag,
  summary: "Get full meal detail (admin view)",
  security: adminSecurity,
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Meal detail with ingredients, tags, visibility, and public requests", {
      ...mealExample,
      visibility: { is_public: false, is_approved: false },
      publicRequests: [{ status: "PENDING_ADMIN", requested_at: "2025-06-14T10:00:00.000Z" }],
    }),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/meals/{meal_id}/approve",
  tags: adminTag,
  summary: "Approve or reject a meal's public request",
  security: adminSecurity,
  request: {
    params: mealIdParam,
    ...body(z.object({
      is_public: z.boolean(),
      is_approved: z.boolean().optional(),
      rejection_reason: z.string().optional(),
    })),
  },
  responses: {
    200: successResponse("Meal approval status updated", {
      ...mealExample,
      visibility: { is_public: true, is_approved: true },
    }),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/meals/{meal_id}/reject",
  tags: adminTag,
  summary: "Reject a meal's public request",
  security: adminSecurity,
  request: {
    params: mealIdParam,
    ...body(z.object({ rejection_reason: z.string().optional() })),
  },
  responses: {
    200: successResponse("Meal rejected", {
      ...mealExample,
      visibility: { is_public: false, is_approved: false },
    }),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Meal not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/admin/meals/{meal_id}",
  tags: adminTag,
  summary: "Delete a meal (admin)",
  security: adminSecurity,
  request: { params: mealIdParam },
  responses: {
    200: successResponse("Meal deleted", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Meal not found"),
  },
});

// --- Ingredient Types ------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/ingredient-types",
  tags: adminTag,
  summary: "List ingredient types",
  security: adminSecurity,
  request: { query: paginationQuery },
  responses: {
    200: successResponse("Ingredient types", { types: [ingredientTypeExample], meta: { total: 12, page: 1, limit: 10, total_pages: 2, has_next: true, has_prev: false } }),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/admin/ingredient-types",
  tags: adminTag,
  summary: "Create an ingredient type",
  security: adminSecurity,
  request: body(z.object({ name: z.string().min(1), description: z.string().optional() })),
  responses: {
    201: successResponse("Ingredient type created", ingredientTypeExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/ingredient-types/{id}",
  tags: adminTag,
  summary: "Update an ingredient type",
  security: adminSecurity,
  request: {
    params: idParam,
    ...body(z.object({ name: z.string().optional(), description: z.string().optional() })),
  },
  responses: {
    200: successResponse("Ingredient type updated", ingredientTypeExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/admin/ingredient-types/{id}",
  tags: adminTag,
  summary: "Delete an ingredient type",
  security: adminSecurity,
  request: { params: idParam },
  responses: {
    200: successResponse("Ingredient type deleted", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Not found"),
  },
});

// --- Allergies ------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/allergies",
  tags: adminTag,
  summary: "List allergy catalog entries",
  security: adminSecurity,
  request: { query: paginationQuery },
  responses: {
    200: successResponse("Allergies list", { allergies: [allergyCatalogExample], meta: { total: 20, page: 1, limit: 10, total_pages: 2, has_next: true, has_prev: false } }),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/admin/allergies",
  tags: adminTag,
  summary: "Create an allergy entry",
  security: adminSecurity,
  request: body(z.object({ name: z.string().min(1), description: z.string().optional() })),
  responses: {
    201: successResponse("Allergy created", allergyCatalogExample, 201),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/allergies/{id}",
  tags: adminTag,
  summary: "Update an allergy entry",
  security: adminSecurity,
  request: {
    params: idParam,
    ...body(z.object({ name: z.string().optional(), description: z.string().optional() })),
  },
  responses: {
    200: successResponse("Allergy updated", allergyCatalogExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/admin/allergies/{id}",
  tags: adminTag,
  summary: "Delete an allergy entry",
  security: adminSecurity,
  request: { params: idParam },
  responses: {
    200: successResponse("Allergy deleted", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Not found"),
  },
});

// --- Reports ---------------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/reports",
  tags: adminTag,
  summary: "List meal reports",
  security: adminSecurity,
  request: {
    query: z.object({
      page: z.string().optional(),
      limit: z.string().optional(),
      meal_id: z.string().optional(),
    }),
  },
  responses: {
    200: successResponse("Meal reports", mealReportListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/admin/reports/{user_id}/{meal_id}",
  tags: adminTag,
  summary: "Dismiss a meal report",
  security: adminSecurity,
  request: {
    params: z.object({ user_id: z.string(), meal_id: z.string() }),
  },
  responses: {
    200: successResponse("Report dismissed", null),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Report not found"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/admin/reports/{user_id}/{meal_id}",
  tags: adminTag,
  summary: "Resolve a meal report",
  security: adminSecurity,
  request: {
    params: z.object({ user_id: z.string(), meal_id: z.string() }),
    ...body(z.object({ action: z.literal("resolve") })),
  },
  responses: {
    200: successResponse("Report resolved", null),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
    404: errorResponse("Report not found"),
  },
});

// --- AI Interactions -------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/ai-interactions",
  tags: adminTag,
  summary: "List AI interaction reports",
  security: adminSecurity,
  request: {
    query: z.object({
      page: z.string().optional(),
      limit: z.string().optional(),
      user_id: z.string().optional(),
    }),
  },
  responses: {
    200: successResponse("AI interaction reports", aiReportListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

// --- Admin Analytics -------------------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/analytics/user-growth",
  tags: adminTag,
  summary: "User growth analytics",
  security: adminSecurity,
  request: {
    query: z.object({
      granularity: z.enum(["daily", "weekly", "monthly"]).optional().openapi({ example: "daily" }),
      days: z.string().optional().openapi({ example: "30" }),
    }),
  },
  responses: {
    200: successResponse("User growth data", userGrowthExample),
    400: errorResponse("Invalid parameters"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/analytics/meal-distribution",
  tags: adminTag,
  summary: "Meal type distribution analytics",
  security: adminSecurity,
  responses: {
    200: successResponse("Meal distribution data", mealDistributionExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/analytics/daily-active",
  tags: adminTag,
  summary: "Daily active users over a window",
  security: adminSecurity,
  request: {
    query: z.object({ days: z.string().optional().openapi({ example: "30" }) }),
  },
  responses: {
    200: successResponse("Daily active users", dailyActiveExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/analytics/public-meals",
  tags: adminTag,
  summary: "Public meal approval analytics",
  security: adminSecurity,
  request: {
    query: z.object({ days: z.string().optional().openapi({ example: "30" }) }),
  },
  responses: {
    200: successResponse("Public meal analytics", publicMealsAnalyticsExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/analytics/top-reported-meals",
  tags: adminTag,
  summary: "Most-reported meals",
  security: adminSecurity,
  request: {
    query: z.object({ limit: z.string().optional().openapi({ example: "10" }) }),
  },
  responses: {
    200: successResponse("Top reported meals", topReportedMealsExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/analytics/recent-activity",
  tags: adminTag,
  summary: "Recent platform activity feed",
  security: adminSecurity,
  request: {
    query: z.object({ limit: z.string().optional().openapi({ example: "10" }) }),
  },
  responses: {
    200: successResponse("Recent activity", recentActivityExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

// --- Audit Log & Email History ---------------------------------------------

registry.registerPath({
  method: "get",
  path: "/api/admin/audit-logs",
  tags: adminTag,
  summary: "List admin audit log entries",
  security: adminSecurity,
  request: {
    query: paginationQuery.extend({
      action: z.string().optional().openapi({ description: "AuditAction enum value" }),
    }),
  },
  responses: {
    200: successResponse("Audit log entries", auditLogListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/admin/emails",
  tags: adminTag,
  summary: "List sent email history",
  security: adminSecurity,
  request: {
    query: z.object({ page: z.string().optional(), limit: z.string().optional() }),
  },
  responses: {
    200: successResponse("Email history", emailHistoryListExample),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

// --- Quick Actions ----------------------------------------------------------

registry.registerPath({
  method: "post",
  path: "/api/admin/actions/send-email",
  tags: adminTag,
  summary: "Send a custom email to a user",
  security: adminSecurity,
  request: body(z.object({
    user_id: z.string(),
    subject: z.string().min(1),
    body: z.string().min(1),
  })),
  responses: {
    200: successResponse("Email queued", { queued: true, user_id: "clh7x9a2k0000xyz1abcd2efg" }),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/admin/actions/send-notification",
  tags: adminTag,
  summary: "Send a push notification to a user",
  security: adminSecurity,
  request: body(z.object({
    user_id: z.string(),
    title: z.string().min(1),
    body: z.string().min(1),
    data: z.record(z.string(), z.string()).optional(),
  })),
  responses: {
    200: successResponse("Notification queued", { queued: true, user_id: "clh7x9a2k0000xyz1abcd2efg" }),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

const broadcastTarget = z.enum(["ALL", "ACTIVE", "SUSPENDED", "SPECIFIC"]);

registry.registerPath({
  method: "post",
  path: "/api/admin/actions/broadcast-notification",
  tags: adminTag,
  summary: "Broadcast push notification to a group of users",
  description: "Sends to ALL users, ACTIVE users, SUSPENDED users, or a SPECIFIC list of user IDs.",
  security: adminSecurity,
  request: body(z.object({
    title: z.string().min(1),
    body: z.string().min(1),
    target: broadcastTarget,
    user_ids: z.array(z.string()).optional().openapi({ description: "Required when target is SPECIFIC" }),
  })),
  responses: {
    200: successResponse("Broadcast sent", broadcastResultExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/admin/actions/broadcast-email",
  tags: adminTag,
  summary: "Broadcast email to a group of users",
  description: "Sends to ALL users, ACTIVE users, SUSPENDED users, or a SPECIFIC list of user IDs.",
  security: adminSecurity,
  request: body(z.object({
    subject: z.string().min(1),
    body: z.string().min(1),
    target: broadcastTarget,
    user_ids: z.array(z.string()).optional().openapi({ description: "Required when target is SPECIFIC" }),
  })),
  responses: {
    200: successResponse("Broadcast sent", broadcastResultExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    403: errorResponse("Admin only"),
  },
});
