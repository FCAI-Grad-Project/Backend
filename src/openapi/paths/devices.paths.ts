import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import { DeviceTokenRequest } from "../components/schemas";

const devicesTag = ["Devices"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: typeof DeviceTokenRequest) => ({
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
    200: successResponse("Token registered"),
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
    200: successResponse("Token removed"),
    401: errorResponse("Not authenticated"),
  },
});
