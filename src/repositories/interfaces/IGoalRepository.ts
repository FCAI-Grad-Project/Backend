import type { UserGoals, UserProfile, UserSettings } from "@prisma/client";

export type GoalSetupData = {
  user_id: string;
  name: string;
  gender: string;
  date_of_birth: Date;
  height: number;
  weight: number;
  waist_cm?: number;
  activity_level: string;
  progress_pace: string;
  cooking_skill?: string;
  body_type?: string;
  time_zone: string;
  goal_type: string;
  dietary_type: string;
  target_weight?: number | null;
  start_weight?: number | null;
  tdee_estimate: number;
  daily_calorie_target: number;
  daily_protein_target: number;
  daily_carb_target: number;
  daily_fat_target: number;
  water_goal_ml: number;
};

export interface IGoalRepository {
  profileExists(user_id: string): Promise<boolean>;
  setupProfile(data: GoalSetupData): Promise<{ profile: UserProfile; goals: UserGoals }>;
  findGoals(user_id: string): Promise<UserGoals | null>;
  updateGoals(user_id: string, data: Partial<UserGoals>): Promise<UserGoals>;
  findProfileAndGoals(user_id: string): Promise<{ profile: UserProfile | null; goals: UserGoals | null }>;
  getRecentLogs(user_id: string, take: number): Promise<Array<{
    date: Date;
    total_calories: number;
    measurement_id: string | null;
  }>>;
  findLatestWeight(user_id: string): Promise<number | null>;
}
