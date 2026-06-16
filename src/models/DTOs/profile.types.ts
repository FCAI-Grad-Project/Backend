import type { Gender, ActivityLevel, ProgressPace, CookingSkill } from "./shared.types";
import type { BodyType } from "./setup.types";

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
