export type GoalsForAdaptation = {
  tdee_estimate: number | null;
  last_adapted_at: Date | null;
  dietary_type: string | null;
  goal_type: string | null;
  adaptation_confidence: number;
  adaptation_offset: number | null;
  plateau_detected_at: Date | null;
};

export type LogForAdaptation = {
  date: Date;
  total_calories: number;
  measurement_id: string | null;
  body_measurement: { weight_kg: number } | null;
};

export type RecentLog = {
  date: Date;
  total_calories: number;
  measurement_id: string | null;
};

export interface IAdaptationRepository {
  getUserGoals(user_id: string): Promise<GoalsForAdaptation | null>;
  getRecentLogs(user_id: string, take: number): Promise<RecentLog[]>;
  countLoggedDays(user_id: string, since: Date): Promise<number>;
  getWindowLogs(user_id: string, since: Date): Promise<LogForAdaptation[]>;
  getUserProfile(user_id: string): Promise<{ progress_pace: string } | null>;
  updateGoals(user_id: string, data: Record<string, unknown>): Promise<void>;
}

export type IGoalAdaptationFn = (user_id: string) => Promise<void>;
