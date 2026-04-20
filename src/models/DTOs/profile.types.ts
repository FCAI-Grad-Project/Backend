import type { Gender, ActivityLevel, ProgressPace, CookingSkill } from "./shared.types";

// ─────────────────────────────────────────────
// PROFILE DTOs
// ─────────────────────────────────────────────

// ── Shared Profile Shape ──────────────────────

export interface UserProfileResponse {
  id: string;
  email: string;
  profile: {
    name: string;
    gender: Gender;
    age?: number;
    height: number; // in cm
    weight: number; // in kg
    activity_level: ActivityLevel;
    progress_pace: ProgressPace;
    cooking_skill: CookingSkill | null;
    time_zone: string;
  };
}

// ── Get Current User Profile (GET /users/me) ──

export type GetMeResponse = UserProfileResponse;

// ── Update User Profile (PUT /users/me/profile) ─

export interface UpdateProfileRequest {
  name?: string;
  gender?: Gender;
  date_of_birth?: string; // ISO date string
  height?: number; // in cm
  weight?: number; // in kg
  activity_level?: ActivityLevel;
  progress_pace?: ProgressPace;
  cooking_skill?: CookingSkill;
  time_zone?: string;
}

export type UpdateProfileResponse = {
  profile: UserProfileResponse["profile"];
};
