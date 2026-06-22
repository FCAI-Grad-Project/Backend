import { z } from "zod";
import type { Gender, ActivityLevel, ProgressPace, CookingSkill } from "./shared.types";
import {
  genderSchema,
  activityLevelSchema,
  progressPaceSchema,
  cookingSkillSchema,
} from "./shared.types";
import type { BodyType } from "./setup.types";
import { bodyTypeSchema } from "./setup.types";

// ---------------------------------------------
// PROFILE DTOs
// ---------------------------------------------

// -- Shared Profile Shape ----------------------

export interface UserProfileResponse {
  id: string;
  email: string;
  profile: {
    name: string;
    image_url: string | null;
    gender: Gender;
    date_of_birth: string;
    age: number;
    height: number;
    weight: number;
    waist_cm: number | null;
    activity_level: ActivityLevel;
    progress_pace: ProgressPace;
    cooking_skill: CookingSkill | null;
    body_type: BodyType | null;
    time_zone: string;
  };
}

// -- Get Current User Profile (GET /users/me) --

export type GetMeResponse = UserProfileResponse;

// -- Update User Profile (PUT /users/me/profile) -

export interface UpdateProfileRequest {
    name: string;
    image_url: string | null;
    gender: Gender;
    date_of_birth: string;
    age: number;
    height: number;
    weight: number;
    waist_cm: number | null;
    activity_level: ActivityLevel;
    progress_pace: ProgressPace;
    cooking_skill: CookingSkill | null;
    body_type: BodyType | null;
    time_zone: string;
}

export type UpdateProfileResponse = {
  profile: UserProfileResponse["profile"];
};

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

export const updateProfileSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  gender: genderSchema.optional(),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
    .optional(),
  height: z.number().positive().optional(),
  weight: z.number().positive().optional(),
  waist_cm: z.number().positive().nullish(),
  activity_level: activityLevelSchema.optional(),
  progress_pace: progressPaceSchema.optional(),
  cooking_skill: cookingSkillSchema.nullish(),
  body_type: bodyTypeSchema.nullish(),
  time_zone: z.string().min(1).max(100).optional(),
});
