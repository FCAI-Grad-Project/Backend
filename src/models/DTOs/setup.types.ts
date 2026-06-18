import { z } from "zod";
import {
  genderSchema,
  activityLevelSchema,
  progressPaceSchema,
  cookingSkillSchema,
} from "./shared.types";
import { goalTypeSchema } from "./goals.types";

// ---------------------------------------------
// SETUP TYPES
// ---------------------------------------------

export type BodyType = "LEAN" | "AVERAGE" | "OVERWEIGHT";
export type DietaryType = "MEDITERRANEAN" | "BALANCED" | "VEGAN" | "PESCATARIAN" | "KETO";

// -- Profile Setup (POST /user/profile/setup) --

export interface SetupProfileRequest {
  // Profile fields
  name: string;
  gender: "MALE" | "FEMALE";
  date_of_birth: string;      // ISO date string
  height: number;             // cm
  weight: number;             // kg
  waist_cm?: number;          // cm — enables Cunningham BMR
  activity_level: string;
  progress_pace: string;
  cooking_skill?: string;
  time_zone: string;
  body_type?: BodyType;       // fallback when waist_cm not provided

  // Goal fields
  goal_type: "LOSE_WEIGHT" | "MAINTAIN" | "GAIN_MUSCLE";
  dietary_type: DietaryType;
  target_weight?: number;     // kg
}

export interface SetupProfileResponse {
  profile: {
    name: string;
    gender: string;
    height: number;
    weight: number;
    activity_level: string;
    progress_pace: string;
    time_zone: string;
  };
  goals: {
    daily_calorie_target: number;
    daily_protein_target: number;
    daily_carb_target: number;
    daily_fat_target: number;
    tdee_estimate: number;
    goal_type: string;
    dietary_type: string;
    adaptation_confidence: number;
  };
}

// -- Goals Status (GET /user/goals/status) --

export interface GoalsStatusResponse {
  tdee_estimate: number | null;
  daily_calorie_target: number | null;
  adaptation_confidence: number;
  last_adapted_at: Date | null;
  adaptation_offset: number | null;
  plateau_detected: boolean;
  streak_days: number;
  days_until_next_adaptation: number | null;
}

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

export const bodyTypeSchema = z.enum(["LEAN", "AVERAGE", "OVERWEIGHT"] as const);
export const dietaryTypeSchema = z.enum([
  "MEDITERRANEAN",
  "BALANCED",
  "VEGAN",
  "PESCATARIAN",
  "KETO",
] as const);

export const setupProfileSchema = z.object({
  name: z.string().min(1).max(255),
  gender: genderSchema,
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected date format YYYY-MM-DD"),
  height: z.number().positive(),
  weight: z.number().positive(),
  waist_cm: z.number().positive().nullish(),
  activity_level: activityLevelSchema,
  progress_pace: progressPaceSchema,
  cooking_skill: cookingSkillSchema.optional(),
  time_zone: z.string().min(1).max(100),
  body_type: bodyTypeSchema.nullish(),

  goal_type: goalTypeSchema,
  dietary_type: dietaryTypeSchema,
  target_weight: z.number().positive().optional(),
});
