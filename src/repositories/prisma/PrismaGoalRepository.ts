import type { PrismaClient, UserGoals, UserProfile } from "@prisma/client";
import type {
  IGoalRepository,
  GoalSetupData,
} from "../interfaces/IGoalRepository";

export class PrismaGoalRepository implements IGoalRepository {
  constructor(private db: PrismaClient) {}

  async profileExists(user_id: string): Promise<boolean> {
    const existing = await this.db.userProfile.findUnique({
      where: { user_id },
    });
    return existing !== null;
  }

  async setupProfile(
    data: GoalSetupData,
  ): Promise<{ profile: UserProfile; goals: UserGoals }> {
    const [profile, goals] = await this.db.$transaction([
      this.db.userProfile.create({
        data: {
          user_id: data.user_id,
          name: data.name,
          gender: data.gender as any,
          date_of_birth: data.date_of_birth,
          height: data.height,
          weight: data.weight,
          waist_cm: data.waist_cm,
          activity_level: data.activity_level as any,
          progress_pace: data.progress_pace as any,
          cooking_skill: data.cooking_skill as any,
          body_type: data.body_type as any,
          time_zone: data.time_zone,
        },
      }),
      this.db.userGoals.create({
        data: {
          user_id: data.user_id,
          goal_type: data.goal_type as any,
          dietary_type: data.dietary_type as any,
          target_weight: data.target_weight,
          start_weight: data.start_weight,
          tdee_estimate: data.tdee_estimate,
          daily_calorie_target: data.daily_calorie_target,
          daily_protein_target: data.daily_protein_target,
          daily_carb_target: data.daily_carb_target,
          daily_fat_target: data.daily_fat_target,
          adaptation_confidence: 0,
        },
      }),
      this.db.userSettings.create({
        data: {
          user_id: data.user_id,
          meal_reminders_enabled: false,
          breakfast_time: "08:00",
          lunch_time: "12:00",
          dinner_time: "19:00",
          water_goal_ml: data.water_goal_ml,
        },
      }),
    ]);
    return { profile, goals };
  }

  findGoals(user_id: string): Promise<UserGoals | null> {
    return this.db.userGoals.findUnique({ where: { user_id } });
  }

  updateGoals(user_id: string, data: Partial<UserGoals>): Promise<UserGoals> {
    return this.db.userGoals.update({ where: { user_id }, data });
  }

  async findProfileAndGoals(user_id: string) {
    const [profile, goals] = await Promise.all([
      this.db.userProfile.findUnique({ where: { user_id } }),
      this.db.userGoals.findUnique({ where: { user_id } }),
    ]);
    return { profile, goals };
  }

  getRecentLogs(user_id: string, take: number) {
    return this.db.dailyLog.findMany({
      where: { user_id },
      orderBy: { date: "desc" },
      take,
      select: { date: true, total_calories: true, measurement_id: true },
    });
  }

  async findLatestWeight(user_id: string): Promise<number | null> {
    const m = await this.db.bodyMeasurement.findFirst({
      where: { user_id },
      orderBy: { recorded_at: "desc" },
      select: { weight_kg: true },
    });
    if (m) return m.weight_kg;
    const p = await this.db.userProfile.findUnique({
      where: { user_id },
      select: { weight: true },
    });
    return p?.weight ?? null;
  }
}
