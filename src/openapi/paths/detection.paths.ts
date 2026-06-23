import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  detectionPendingExample,
  detectionCompletedExample,
  detectionHistoryExample,
} from "../components/examples";

const detectionTag = ["Food Detection"];
const bearer = [{ bearerAuth: [] }];

const detectionIdParam = z.object({
  id: z.string().openapi({ example: "cldetect0001abcdef" }),
});

registry.registerPath({
  method: "post",
  path: "/api/detection",
  tags: detectionTag,
  summary: "Submit a food image for AI detection",
  description:
    "Uploads an image, creates a pending detection record, and queues it for ML processing. The result is filled in asynchronously — poll `GET /api/detection/{id}`.",
  security: bearer,
  request: {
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
    202: successResponse("Detection submitted successfully", detectionPendingExample, 202),
    400: errorResponse("Image file is required"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/detection",
  tags: detectionTag,
  summary: "List the authenticated user's detection history",
  security: bearer,
  request: {
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "10" }),
    }),
  },
  responses: {
    200: successResponse("Paginated detection history", detectionHistoryExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/detection/{id}",
  tags: detectionTag,
  summary: "Get a single detection result by ID",
  security: bearer,
  request: { params: detectionIdParam },
  responses: {
    200: successResponse("Detection result", detectionCompletedExample),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Detection not found"),
  },
});
