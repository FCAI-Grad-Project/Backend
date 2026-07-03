import type { Prisma } from "@prisma/client";
import type { AccountStatus } from "../../models/enums";

export type UpdateProfileData = {
  activity_level?: string;
  cooking_skill?: string;
  date_of_birth?: Date;
  gender?: string;
  height?: number;
  name?: string;
  progress_pace?: string;
  time_zone?: string;
  weight?: number;
};

export type UserWithProfile = Prisma.UserGetPayload<{
  include: { profile: true };
}>;

export type UserProfileWithSettings = Prisma.UserProfileGetPayload<{
  include: { user: { select: { settings: true } } };
}>;

export interface IUserRepository {
  findById(user_id: string): Promise<UserWithProfile | null>;
  updateProfile(user_id: string, data: UpdateProfileData): Promise<any>;
  updateAvatarKey(user_id: string, key: string | null): Promise<void>;
  getSettings(user_id: string): Promise<any | null>;
  updateSettings(user_id: string, data: any): Promise<any>;
  getAllAllergies(): Promise<{ id: string; name: string; description: string | null }[]>;
  getAllergies(user_id: string): Promise<any[]>;
  findAllergyById(allergy_id: string): Promise<{ id: string; name: string; description: string | null } | null>;
  addAllergy(user_id: string, allergy_id: string, severity?: string): Promise<any>;
  removeAllergy(user_id: string, allergy_id: string): Promise<void>;
  deleteAccount(user_id: string): Promise<void>;

  getAvatarKey(user_id: string): Promise<{ image_key: string | null } | null>;
  getWaterSettings(user_id: string): Promise<{ water_goal_ml: number | null; water_cup_size_ml: number | null } | null>;
  findAllergy(user_id: string, allergy_id: string): Promise<any | null>;
  getPreferences(user_id: string): Promise<Array<{ ingredient: { id: string; name: string }; is_disliked: boolean }>>;
  addPreference(user_id: string, ingredient_id: string, is_disliked: boolean): Promise<{ ingredient_id: string; is_disliked: boolean }>;
  findPreference(user_id: string, ingredient_id: string): Promise<any | null>;
  removePreference(user_id: string, ingredient_id: string): Promise<void>;

  // Needed by INotificationService adapter
  findProfileWithSettings(user_id: string): Promise<UserProfileWithSettings | null>;
}
