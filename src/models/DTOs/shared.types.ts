import { z } from "zod";

// ---------------------------------------------
// SHARED TYPES & ENUMS
// ---------------------------------------------

export type Gender = "MALE" | "FEMALE";
export type ActivityLevel =
  | "SEDENTARY"
  | "LIGHTLY_ACTIVE"
  | "MODERATELY_ACTIVE"
  | "VERY_ACTIVE"
  | "EXTRA_ACTIVE";
export type ProgressPace = "RELAXED" | "BALANCED" | "AGGRESSIVE";
export type CookingSkill = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
export type Severity = "LOW" | "MEDIUM" | "HIGH";
export type DietaryType = "MEDITERRANEAN" | "BALANCED" | "VEGAN" | "PESCATARIAN" | "KETO";

// Pagination types
export interface PaginationRequest {
  page?: number;
  limit?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

export const genderSchema = z.enum(["MALE", "FEMALE"] as const);
export const activityLevelSchema = z.enum([
  "SEDENTARY",
  "LIGHTLY_ACTIVE",
  "MODERATELY_ACTIVE",
  "VERY_ACTIVE",
  "EXTRA_ACTIVE",
] as const);
export const progressPaceSchema = z.enum(["RELAXED", "BALANCED", "AGGRESSIVE"] as const);
export const cookingSkillSchema = z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const);
export const dietaryTypeSchema = z.enum([
  "MEDITERRANEAN",
  "BALANCED",
  "VEGAN",
  "PESCATARIAN",
  "KETO",
] as const);

export const paginationRequestSchema = z.object({
  page: z.number().int().positive().optional().default(1),
  limit: z.number().int().positive().max(100).optional().default(10),
});

export const makePaginationSchema = (defaultLimit = 10) =>
  z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(defaultLimit),
  });

export const PaginationSchema = makePaginationSchema();
export type PaginationType = z.infer<typeof PaginationSchema>;

export const userProfileSchema = z.object({
  name: z.string().min(1).max(255),
  gender: genderSchema,
  date_of_birth: z.string().datetime(),
  height: z.number().positive(),
  weight: z.number().positive(),
  activity_level: activityLevelSchema,
  progress_pace: progressPaceSchema,
  cooking_skill: cookingSkillSchema,
  time_zone: z.string().min(1).max(50),
});

export const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  profile: userProfileSchema,
});

export const updateUserSchema = z.object({
  email: z.string().email().optional(),
  profile: userProfileSchema.partial().optional(),
});
