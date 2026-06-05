import express, { type Request, Router } from "express";
import { StatusCodes } from "http-status-codes";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendSuccess, sendError } from "../../utils/send_response";
import { ChatService } from "./chat.service";
import { db } from "../../lib/db";
import { llm } from "../../lib/llm";
import { PrismaChatRepository } from "../../repositories/prisma/PrismaChatRepository";
import { z } from "zod";
import type { AIReportReason } from "../../models/enums";
import { validateRequest } from "../../middleware/validateRequest";
import {
  makePaginationSchema,
  type PaginationType,
} from "../../models/DTOs/shared.types";

const SessionsPaginationSchema = makePaginationSchema(20);
const MessagesPaginationSchema = makePaginationSchema(50);

const chat_service = new ChatService(new PrismaChatRepository(db), llm);
export const chat_router: Router = express.Router();

const ReportSchema = z.object({
  reason: z.enum([
    "WRONG_INFORMATION",
    "HARMFUL_CONTENT",
    "NOT_HELPFUL",
    "IRRELEVANT_RESPONSE",
    "OTHER",
  ]),
  details: z.string().max(1000).optional(),
});

// --- Sessions ---

chat_router.get(
  "/sessions",
  auth_middleware,
  validateRequest(SessionsPaginationSchema, "query"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const { page, limit } = req.parsed.query as PaginationType;
    const data = await chat_service.get_sessions(user_id, page, limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data });
  },
);

chat_router.post("/sessions", auth_middleware, async (req: Request, res) => {
  const user_id = req.user!.id;
  const { title } = req.body;
  const session = await chat_service.create_session(user_id, title);
  return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: session });
});

chat_router.patch(
  "/sessions/:session_id",
  auth_middleware,
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const session_id = req.params.session_id as string;
    const { title } = req.body;
    if (!title?.trim()) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "title is required",
      });
    }
    const session = await chat_service.rename_session(
      user_id,
      session_id,
      title.trim(),
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: session });
  },
);

chat_router.delete(
  "/sessions/:session_id",
  auth_middleware,
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const session_id = req.params.session_id as string;
    await chat_service.delete_session(user_id, session_id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Session deleted",
    });
  },
);

// --- Messages ---

chat_router.get(
  "/sessions/:session_id/messages",
  auth_middleware,
  validateRequest(MessagesPaginationSchema, "query"),
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const session_id = req.params.session_id as string;
    const { page, limit } = req.parsed.query as PaginationType;
    const data = await chat_service.get_session_messages(user_id, session_id, page, limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data });
  },
);

// --- Reports ---

chat_router.post(
  "/interactions/:interaction_id/report",
  auth_middleware,
  async (req: Request, res) => {
    const user_id = req.user!.id;
    const interaction_id = req.params.interaction_id as string;

    const parsed = ReportSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: parsed.error.issues[0]?.message ?? "Invalid report data",
      });
    }

    await chat_service.report_interaction(
      user_id,
      interaction_id,
      parsed.data.reason as AIReportReason,
      parsed.data.details,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Report submitted",
    });
  },
);
