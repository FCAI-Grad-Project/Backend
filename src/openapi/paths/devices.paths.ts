import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import { deviceTokenExample } from "../components/examples";
import { DeviceTokenRequest } from "../components/schemas";

const devicesTag = ["Devices"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

registry.registerPath({
  method: "post",
  path: "/api/devices/token",
  tags: devicesTag,
  summary: "Register a device push notification token",
  security: bearer,
  request: body(DeviceTokenRequest),
  responses: {
    200: successResponse("Token registered", deviceTokenExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/devices/token",
  tags: devicesTag,
  summary: "Unregister device push notification token",
  security: bearer,
  request: body(DeviceTokenRequest),
  responses: {
    200: successResponse("Token removed", null),
    401: errorResponse("Not authenticated"),
  },
});

// --- Debug helpers (non-production environments only) ----------------------

registry.registerPath({
  method: "post",
  path: "/api/devices/debug/notify",
  tags: devicesTag,
  summary: "Send a test push notification (non-production only)",
  description: "Available only when the server is not running in production.",
  security: bearer,
  request: body(
    z.object({
      user_id: z.string(),
      title: z.string(),
      body: z.string(),
      data: z.record(z.string(), z.string()).optional(),
    }),
  ),
  responses: {
    200: successResponse("Notification queued", null),
    400: errorResponse("user_id, title, and body are required"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/devices/debug/email",
  tags: devicesTag,
  summary: "Send a test email to the authenticated user (non-production only)",
  description: "Available only when the server is not running in production.",
  security: bearer,
  responses: {
    200: successResponse("Email queued", null),
    401: errorResponse("Not authenticated"),
  },
});
