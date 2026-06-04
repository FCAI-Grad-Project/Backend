import type { Prisma, AccountStatus } from "@prisma/client";

export type UserWithProfile = Prisma.UserGetPayload<{
  include: { profile: true };
}>;

export type UserProfileWithSettings = Prisma.UserProfileGetPayload<{
  include: { user: { select: { settings: true } } };
}>;

export interface IUserRepository {
  findById(user_id: string): Promise<UserWithProfile | null>;
  updateProfile(user_id: string, data: Prisma.UserProfileUpdateInput): Promise<any>;
  updateAvatarKey(user_id: string, key: string | null): Promise<void>;
  getSettings(user_id: string): Promise<any | null>;
  updateSettings(user_id: string, data: any): Promise<any>;
  getAllergies(user_id: string): Promise<any[]>;
  addAllergy(user_id: string, allergy_id: string, severity?: string): Promise<any>;
  removeAllergy(user_id: string, allergy_id: string): Promise<void>;
  deleteAccount(user_id: string): Promise<void>;

  // Needed by INotificationService adapter
  findProfileWithSettings(user_id: string): Promise<UserProfileWithSettings | null>;
}
