import type { PrismaClient } from "@prisma/client";
import type {
  IAdaptationRepository,
  GoalsForAdaptation,
  LogForAdaptation,
  RecentLog,
} from "../interfaces/IAdaptationRepository";

export class PrismaAdaptationRepository implements IAdaptationRepository {
  constructor(private db: PrismaClient) {}

  getUserGoals(user_id: string): Promise<GoalsForAdaptation | null> {
    return this.db.userGoals.findUnique({
      where: { user_id },
      select: {
        tdee_estimate: true,
        last_adapted_at: true,
        dietary_type: true,
        goal_type: true,
        adaptation_confidence: true,
        adaptation_offset: true,
        plateau_detected_at: true,
      },
    });
  }

  getRecentLogs(user_id: string, take: number): Promise<RecentLog[]> {
    return this.db.dailyLog.findMany({
      where: { user_id },
      orderBy: { date: "desc" },
      take,
      select: { date: true, total_calories: true, measurement_id: true },
    });
  }

  countLoggedDays(user_id: string, since: Date): Promise<number> {
    return this.db.dailyLog.count({
      where: {
        user_id,
        date: { gte: since },
        total_calories: { gt: 0 },
        measurement_id: { not: null },
      },
    });
  }

  getWindowLogs(user_id: string, since: Date): Promise<LogForAdaptation[]> {
    return this.db.dailyLog.findMany({
      where: {
        user_id,
        date: { gte: since },
        total_calories: { gt: 0 },
        measurement_id: { not: null },
      },
      orderBy: { date: "asc" },
      select: {
        total_calories: true,
        date: true,
        measurement_id: true,
        body_measurement: { select: { weight_kg: true } },
      },
    });
  }

  getUserProfile(user_id: string): Promise<{ progress_pace: string } | null> {
    return this.db.userProfile.findUnique({
      where: { user_id },
      select: { progress_pace: true },
    }) as Promise<{ progress_pace: string } | null>;
  }

  async updateGoals(user_id: string, data: Record<string, unknown>): Promise<void> {
    await this.db.userGoals.update({ where: { user_id }, data });
  }
}
