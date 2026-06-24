import { z } from "zod";

// ---------------------------------------------
// GOALS TYPES & ENUMS
// ---------------------------------------------

export type GoalType = "LOSE_WEIGHT" | "MAINTAIN" | "GAIN_MUSCLE";
export type DietaryType = "OMNIVORE" | "VEGETARIAN" | "VEGAN" | "KETO" | "PALEO";

// ---------------------------------------------
// GOALS DTOs
// ---------------------------------------------

// -- Get User Goals (GET /users/me/goals) --

export interface UserGoalsResponse {
  user_id: string;
  daily_protein_target: number;
  daily_carb_target: number;
  daily_fat_target: number;
  daily_calorie_target: number | null;
  goal_type: GoalType | null;
  target_weight: number | null;
  start_weight: number | null;
  dietary_type: DietaryType | null;
  updated_at: Date;
}

export type GetUserGoalsResponse = UserGoalsResponse;

// -- Update User Goals (PUT /users/me/goals) --

export interface UpdateUserGoalsRequest {
  daily_protein_target?: number;
  daily_carb_target?: number;
  daily_fat_target?: number;
  goal_type?: GoalType;
  target_weight?: number;
  dietary_type?: DietaryType;
}

export type UpdateUserGoalsResponse = {
  goals: UserGoalsResponse;
};

// -- Recalculate Goals (POST /users/me/goals/recalculate) --

export type RecalculateGoalsResponse = UpdateUserGoalsResponse;

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

export const goalTypeSchema = z.enum(["LOSE_WEIGHT", "MAINTAIN", "GAIN_MUSCLE"] as const);
export const dietaryTypeSchema = z.enum(["OMNIVORE", "VEGETARIAN", "VEGAN", "KETO", "PALEO"] as const);

export const userGoalsResponseSchema = z.object({
  user_id: z.string(),
  daily_protein_target: z.number().positive(),
  daily_carb_target: z.number().positive(),
  daily_fat_target: z.number().positive(),
  daily_calorie_target: z.number().positive().nullable(),
  goal_type: goalTypeSchema.nullable(),
  target_weight: z.number().positive().nullable(),
  start_weight: z.number().positive().nullable(),
  dietary_type: dietaryTypeSchema.nullable(),
  updated_at: z.date(),
});

export const updateUserGoalsRequestSchema = z.object({
  daily_protein_target: z.number().positive().optional(),
  daily_carb_target: z.number().positive().optional(),
  daily_fat_target: z.number().positive().optional(),
  goal_type: goalTypeSchema.nullable().optional(),
  target_weight: z.number().positive().nullable().optional(),
  dietary_type: dietaryTypeSchema.nullable().optional(),
});

export const updateUserGoalsResponseSchema = z.object({
  goals: userGoalsResponseSchema,
});

export const recalculateGoalsResponseSchema = updateUserGoalsResponseSchema;

// -- Goals Status (GET /users/me/goals/status) --

export interface GoalsStatusResponse {
  goal_type:                  GoalType | null;
  current_weight:             number | null;
  target_weight:              number | null;
  goal_progress_pct:          number | null;
  status_label:               string | null;
  tdee_estimate:              number | null;
  daily_calorie_target:       number | null;
  adaptation_confidence:      number;
  last_adapted_at:            Date | null;
  adaptation_offset:          number | null;
  plateau_detected:           boolean;
  streak_days:                number;
  days_until_next_adaptation: number | null;
}
