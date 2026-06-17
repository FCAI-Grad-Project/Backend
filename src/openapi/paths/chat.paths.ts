import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import {
  chatSessionExample,
  chatSessionListExample,
  chatMessagesExample,
} from "../components/examples";
import {
  CreateSessionRequest,
  RenameSessionRequest,
  ReportInteractionRequest,
} from "../components/schemas";

const chatTag = ["Chat"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

const sessionIdParam = z.object({ session_id: z.string() });

registry.registerPath({
  method: "get",
  path: "/api/chat/sessions",
  tags: chatTag,
  summary: "List chat sessions for the authenticated user",
  security: bearer,
  request: {
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "20" }),
    }),
  },
  responses: {
    200: successResponse("Paginated session list", chatSessionListExample),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/chat/sessions",
  tags: chatTag,
  summary: "Create a new chat session",
  security: bearer,
  request: body(CreateSessionRequest),
  responses: {
    201: successResponse("Session created", chatSessionExample, 201),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/chat/sessions/{session_id}",
  tags: chatTag,
  summary: "Rename a chat session",
  security: bearer,
  request: { params: sessionIdParam, ...body(RenameSessionRequest) },
  responses: {
    200: successResponse("Session renamed", { ...chatSessionExample, title: "Cutting meal ideas" }),
    400: errorResponse("Title is required"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Session not found"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/chat/sessions/{session_id}",
  tags: chatTag,
  summary: "Delete a chat session and its messages",
  security: bearer,
  request: { params: sessionIdParam },
  responses: {
    200: successResponse("Session deleted", null),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Session not found"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/chat/sessions/{session_id}/messages",
  tags: chatTag,
  summary: "Get messages for a chat session",
  security: bearer,
  request: {
    params: sessionIdParam,
    query: z.object({
      page: z.string().optional().openapi({ example: "1" }),
      limit: z.string().optional().openapi({ example: "50" }),
    }),
  },
  responses: {
    200: successResponse("Paginated message list", chatMessagesExample),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Session not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/chat/interactions/{interaction_id}/report",
  tags: chatTag,
  summary: "Report an AI interaction response",
  description: "Real-time chat messaging is handled via WebSocket (connect to ws://<host>/api/chat with Bearer token).",
  security: bearer,
  request: {
    params: z.object({ interaction_id: z.string() }),
    ...body(ReportInteractionRequest),
  },
  responses: {
    200: successResponse("Report submitted", null),
    400: errorResponse("Validation error"),
    401: errorResponse("Not authenticated"),
    404: errorResponse("Interaction not found"),
  },
});
