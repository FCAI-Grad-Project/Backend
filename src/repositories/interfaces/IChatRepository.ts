import type { ChatSession, AIInteraction, Prisma } from "@prisma/client";
import type { AIReportReason } from "../../models/enums";

export type SessionSummary = {
  id: string;
  title: string;
  created_at: Date;
  updated_at: Date;
  _count: { interactions: number };
};

export type InteractionSummary = {
  id: string;
  user_message: string;
  ai_response: string;
  meal_id: string | null;
  is_reported: boolean;
  report_reason: string | null;
  created_at: Date;
};

export type ConversationTurn = {
  user_message: string;
  ai_response: string;
};

export type UserLLMContext = Prisma.UserGetPayload<{
  include: {
    profile: true;
    goals: true;
    allergies: { include: { allergy: true } };
  };
}>;

export type DailyLogForLLM = {
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
  water_ml: number | null;
};

export type MealLLMContext = Prisma.MealGetPayload<{
  include: {
    ingredients: { include: { ingredient: true } };
    tags: { include: { tag: true } };
  };
}>;

export type CreateInteractionData = {
  user_id: string;
  session_id: string;
  user_message: string;
  ai_response: string;
  meal_id: string | null;
};

export type UpdateInteractionData = {
  is_reported: boolean;
  report_reason: AIReportReason;
  report_details: string | null;
};

export type SessionTitleInfo = {
  title: string;
  interaction_count: number;
};

export interface IChatRepository {
  // Sessions
  findSessions(user_id: string, skip: number, take: number): Promise<SessionSummary[]>;
  countSessions(user_id: string): Promise<number>;
  createSession(user_id: string, title: string): Promise<ChatSession>;
  findSession(user_id: string, session_id: string): Promise<ChatSession | null>;
  updateSession(session_id: string, data: { title?: string; updated_at?: Date }): Promise<ChatSession>;
  deleteSession(session_id: string): Promise<void>;

  // Interactions
  findInteractions(session_id: string, skip: number, take: number): Promise<InteractionSummary[]>;
  countInteractions(session_id: string): Promise<number>;
  findInteraction(interaction_id: string, user_id: string): Promise<AIInteraction | null>;
  updateInteraction(id: string, data: UpdateInteractionData): Promise<AIInteraction>;
  createInteraction(data: CreateInteractionData): Promise<AIInteraction>;
  getRecentHistory(session_id: string, take: number): Promise<ConversationTurn[]>;

  // LLM context data
  getUserLLMContext(user_id: string): Promise<UserLLMContext | null>;
  getDailyLogForLLM(user_id: string, date: string): Promise<DailyLogForLLM | null>;
  getMealLLMContext(meal_id: string): Promise<MealLLMContext | null>;
  getSessionTitleInfo(session_id: string): Promise<SessionTitleInfo | null>;
}
