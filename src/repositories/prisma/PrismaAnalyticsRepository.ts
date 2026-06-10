import type { PrismaClient } from "@prisma/client";
import type {
  IAnalyticsRepository,
  DailyLogStats,
  GoalTargets,
  WeightDataPoint,
} from "../interfaces/IAnalyticsRepository";

export class PrismaAnalyticsRepository implements IAnalyticsRepository {
  constructor(private db: PrismaClient) {}

  getDailyLogs(
    user_id: string,
    from: Date,
    to: Date,
  ): Promise<DailyLogStats[]> {
    return this.db.dailyLog.findMany({
      where: {
        user_id,
        date: { gte: from, lte: to },
        total_calories: { gt: 0 },
      },
      select: {
        date: true,
        total_calories: true,
        total_protein: true,
        total_carbs: true,
        total_fat: true,
        total_fiber: true,
      },
      orderBy: { date: "asc" },
    });
  }

  getGoalTargets(user_id: string): Promise<GoalTargets | null> {
    return this.db.userGoals.findUnique({
      where: { user_id },
      select: {
        daily_calorie_target: true,
        daily_protein_target: true,
        daily_carb_target: true,
        daily_fat_target: true,
      },
    });
  }

  getWeightMeasurements(
    user_id: string,
    from: Date,
    to: Date,
  ): Promise<WeightDataPoint[]> {
    return this.db.bodyMeasurement.findMany({
      where: { user_id, recorded_at: { gte: from, lte: to } },
      select: { recorded_at: true, weight_kg: true },
      orderBy: { recorded_at: "asc" },
    });
  }
}
