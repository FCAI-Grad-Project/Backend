import { WebSocketServer, type WebSocket } from "ws";
import type { IncomingMessage } from "http";
import type { Server } from "http";
import jwt from "jsonwebtoken";
import OpenAI from "openai";
import { env } from "../../config/env";
import { ChatService } from "./chat.service";
import { NotFoundError } from "../../errors/app.error";
import logger from "../../utils/logger";
import { check_llm_rate_limit } from "../../middleware/rateLimiter";

// How long an unauthenticated connection has to send the auth frame before we close it
const AUTH_TIMEOUT_MS = 10_000;

type AuthenticatedUser = { id: string; email: string; role: string };

type ClientMessage =
  | { type: "auth"; token: string }
  | { type: "chat"; content: string; session_id?: string; meal_id?: string }
  | { type: "ping" };

type ServerMessage =
  | { type: "authenticated" }
  | { type: "session_created"; session_id: string; title: string }
  | { type: "chunk"; content: string }
  | { type: "done"; interaction_id: string; session_id: string }
  | { type: "error"; message: string; code?: string }
  | { type: "pong" };

function send(ws: WebSocket, data: ServerMessage) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function verify_token(token: string): AuthenticatedUser | null {
  try {
    return jwt.verify(token, env.auth.jwt_secret) as AuthenticatedUser;
  } catch {
    return null;
  }
}

export function attach_chat_websocket(server: Server, chat_service: ChatService) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: env.ws.max_payload });

  server.on("upgrade", (req, socket, head) => {
    const pathname = new URL(req.url ?? "", "ws://localhost").pathname;
    if (pathname !== "/api/chat/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket as never, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws: WebSocket, _req: IncomingMessage) => {
    let user: AuthenticatedUser | null = null;
    let is_processing = false;

    const auth_timeout = setTimeout(() => {
      if (!user) {
        send(ws, { type: "error", message: "Authentication timeout", code: "AUTH_TIMEOUT" });
        ws.close(1008, "Authentication timeout");
      }
    }, AUTH_TIMEOUT_MS);

    ws.on("message", async (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        send(ws, { type: "error", message: "Invalid JSON" });
        return;
      }

      if (msg.type === "auth") {
        if (user) {
          send(ws, { type: "error", message: "Already authenticated", code: "ALREADY_AUTHED" });
          return;
        }
        const decoded = verify_token(msg.token);
        if (!decoded) {
          send(ws, { type: "error", message: "Invalid or expired token", code: "AUTH_FAILED" });
          ws.close(1008, "Unauthorized");
          return;
        }
        user = decoded;
        clearTimeout(auth_timeout);
        send(ws, { type: "authenticated" });
        return;
      }

      if (!user) {
        send(ws, { type: "error", message: "Send an auth frame first", code: "UNAUTHENTICATED" });
        return;
      }

      if (msg.type === "ping") {
        send(ws, { type: "pong" });
        return;
      }

      if (msg.type !== "chat") {
        send(ws, { type: "error", message: "Unknown message type" });
        return;
      }

      if (is_processing) {
        send(ws, { type: "error", message: "Still processing previous message", code: "BUSY" });
        return;
      }

      if (!msg.content?.trim()) {
        send(ws, { type: "error", message: "content must not be empty" });
        return;
      }

      if (!await check_llm_rate_limit(user.id)) {
        send(ws, { type: "error", message: "Rate limit exceeded, slow down", code: "RATE_LIMITED" });
        return;
      }

      is_processing = true;

      try {
        let session_id = msg.session_id;

        if (!session_id) {
          const session = await chat_service.create_session(user.id);
          session_id = session.id;
          send(ws, { type: "session_created", session_id: session.id, title: session.title });
        } else {
          try {
            await chat_service.get_session(user.id, session_id);
          } catch (err) {
            if (err instanceof NotFoundError) {
              send(ws, { type: "error", message: "Session not found", code: "SESSION_NOT_FOUND" });
              is_processing = false;
              return;
            }
            throw err;
          }
        }

        const result = await chat_service.stream_response({
          user_id: user.id,
          session_id,
          content: msg.content,
          meal_id: msg.meal_id,
          on_chunk: (chunk) => send(ws, { type: "chunk", content: chunk }),
        });

        send(ws, { type: "done", interaction_id: result.interaction_id, session_id: result.session_id });
      } catch (err: unknown) {
        logger.error(err, "Chat WS processing error");
        if (err instanceof OpenAI.APIError) {
          send(ws, {
            type: "error",
            message:
              "The AI service is temporarily unavailable. Please try again in a moment.",
            code: "LLM_UNAVAILABLE",
          });
        } else {
          send(ws, { type: "error", message: "Failed to process message" });
        }
      } finally {
        is_processing = false;
      }
    });

    ws.on("close", () => clearTimeout(auth_timeout));
    ws.on("error", (err) => logger.error(err, "Chat WebSocket error"));
  });
}
