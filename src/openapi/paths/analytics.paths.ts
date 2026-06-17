import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import { userStatsExample } from "../components/examples";

const analyticsTag = ["Analytics"];
const bearer = [{ bearerAuth: [] }];

registry.registerPath({
  method: "get",
  path: "/api/analytics/stats",
  tags: analyticsTag,
  summary: "Get user nutrition and progress statistics",
  security: bearer,
  request: {
    query: z.object({
      from: z.string().optional().openapi({ example: "2025-05-01" }),
      to: z.string().optional().openapi({ example: "2025-06-04" }),
    }),
  },
  responses: {
    200: successResponse("User statistics", userStatsExample),
    400: errorResponse("Invalid date range"),
    401: errorResponse("Not authenticated"),
  },
});
