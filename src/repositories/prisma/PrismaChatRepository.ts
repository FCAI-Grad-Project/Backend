import type { PrismaClient, AIInteraction, ChatSession } from "@prisma/client";
import type {
  IChatRepository,
  SessionSummary,
  InteractionSummary,
  ConversationTurn,
  UserLLMContext,
  DailyLogForLLM,
  MealLLMContext,
  CreateInteractionData,
  UpdateInteractionData,
  SessionTitleInfo,
} from "../interfaces/IChatRepository";

export class PrismaChatRepository implements IChatRepository {
  constructor(private db: PrismaClient) {}

  findSessions(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<SessionSummary[]> {
    return this.db.chatSession.findMany({
      where: { user_id },
      orderBy: { updated_at: "desc" },
      skip,
      take,
      select: {
        id: true,
        title: true,
        created_at: true,
        updated_at: true,
        _count: { select: { interactions: true } },
      },
    });
  }

  countSessions(user_id: string): Promise<number> {
    return this.db.chatSession.count({ where: { user_id } });
  }

  createSession(user_id: string, title: string): Promise<ChatSession> {
    return this.db.chatSession.create({ data: { user_id, title } });
  }

  findSession(
    user_id: string,
    session_id: string,
  ): Promise<ChatSession | null> {
    return this.db.chatSession.findFirst({
      where: { id: session_id, user_id },
    });
  }

  updateSession(
    session_id: string,
    data: { title?: string; updated_at?: Date },
  ): Promise<ChatSession> {
    return this.db.chatSession.update({ where: { id: session_id }, data });
  }

  deleteSession(session_id: string): Promise<void> {
    return this.db.chatSession
      .delete({ where: { id: session_id } })
      .then(() => undefined);
  }

  findInteractions(
    session_id: string,
    skip: number,
    take: number,
  ): Promise<InteractionSummary[]> {
    return this.db.aIInteraction.findMany({
      where: { session_id },
      orderBy: { created_at: "asc" },
      skip,
      take,
      select: {
        id: true,
        user_message: true,
        ai_response: true,
        meal_id: true,
        is_reported: true,
        report_reason: true,
        created_at: true,
      },
    }) as Promise<InteractionSummary[]>;
  }

  countInteractions(session_id: string): Promise<number> {
    return this.db.aIInteraction.count({ where: { session_id } });
  }

  findInteraction(
    interaction_id: string,
    user_id: string,
  ): Promise<AIInteraction | null> {
    return this.db.aIInteraction.findFirst({
      where: { id: interaction_id, user_id },
    });
  }

  updateInteraction(
    id: string,
    data: UpdateInteractionData,
  ): Promise<AIInteraction> {
    return this.db.aIInteraction.update({ where: { id }, data });
  }

  createInteraction(data: CreateInteractionData): Promise<AIInteraction> {
    return this.db.aIInteraction.create({ data });
  }

  getRecentHistory(
    session_id: string,
    take: number,
  ): Promise<ConversationTurn[]> {
    return this.db.aIInteraction.findMany({
      where: { session_id },
      orderBy: { created_at: "desc" },
      take,
      select: { user_message: true, ai_response: true },
    });
  }

  getUserLLMContext(user_id: string): Promise<UserLLMContext | null> {
    return this.db.user.findUnique({
      where: { id: user_id },
      include: {
        profile: true,
        goals: true,
        allergies: { include: { allergy: true } },
      },
    });
  }

  getDailyLogForLLM(
    user_id: string,
    date: string,
  ): Promise<DailyLogForLLM | null> {
    return this.db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(date) } },
      select: {
        total_calories: true,
        total_protein: true,
        total_carbs: true,
        total_fat: true,
        water_ml: true,
      },
    });
  }

  getMealLLMContext(meal_id: string): Promise<MealLLMContext | null> {
    return this.db.meal.findUnique({
      where: { id: meal_id },
      include: {
        ingredients: { include: { ingredient: true } },
        tags: { include: { tag: true } },
      },
    });
  }

  async getSessionTitleInfo(
    session_id: string,
  ): Promise<SessionTitleInfo | null> {
    const result = await this.db.chatSession.findUnique({
      where: { id: session_id },
      select: { title: true, _count: { select: { interactions: true } } },
    });
    if (!result) return null;
    return {
      title: result.title,
      interaction_count: result._count.interactions,
    };
  }
}
