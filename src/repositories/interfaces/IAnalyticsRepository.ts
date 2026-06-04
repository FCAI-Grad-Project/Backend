export type DailyLogStats = {
  date: Date;
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
  total_fiber: number | null;
};

export type GoalTargets = {
  daily_calorie_target: number | null;
  daily_protein_target: number;
  daily_carb_target: number;
  daily_fat_target: number;
};

export type WeightDataPoint = {
  recorded_at: Date;
  weight_kg: number;
};

export interface IAnalyticsRepository {
  getDailyLogs(user_id: string, from: Date, to: Date): Promise<DailyLogStats[]>;
  getGoalTargets(user_id: string): Promise<GoalTargets | null>;
  getWeightMeasurements(user_id: string, from: Date, to: Date): Promise<WeightDataPoint[]>;
}
