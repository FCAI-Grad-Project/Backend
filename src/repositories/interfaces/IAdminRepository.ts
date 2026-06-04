import type { AccountStatus, MealPublicRequestStatus, Prisma, Role } from "@prisma/client";

export type AdminUserListItem = {
  id: string;
  email: string;
  role: Role;
  account_status: AccountStatus;
  created_at: Date;
  updated_at: Date;
  profile: { name: string; gender: string; date_of_birth: Date } | null;
  _count: { created_meals: number; daily_logs: number };
};

export type UserGrowthBucket = { date: Date; count: bigint };
export type MealTypeGroup = { type: string; _count: { type: number } };

export interface IAdminRepository {
  // Users
  findUsers(where: Prisma.UserWhereInput, skip: number, take: number): Promise<AdminUserListItem[]>;
  countUsers(where: Prisma.UserWhereInput): Promise<number>;
  findUserById(user_id: string): Promise<any | null>;
  updateUserStatus(user_id: string, status: AccountStatus): Promise<any>;
  updateUserRole(user_id: string, role: Role): Promise<any>;
  deleteUser(user_id: string): Promise<void>;
  findUserEmail(user_id: string): Promise<{ email: string } | null>;

  // Meals (admin view)
  findMeals(where: Prisma.MealWhereInput, skip: number, take: number): Promise<any[]>;
  countMeals(where: Prisma.MealWhereInput): Promise<number>;
  findMealById(meal_id: string): Promise<{ id: string; name: string } | null>;
  findPendingPublicRequest(meal_id: string): Promise<{ id: string } | null>;
  approveMeal(params: {
    meal_id: string;
    is_public: boolean;
    is_approved: boolean;
    admin_id: string;
    rejection_reason?: string;
    pending_request_id?: string;
  }): Promise<{ is_public: boolean; is_approved: boolean; updated_at: Date }>;

  // Reports
  findMealReports(where: Prisma.MealReportWhereInput, skip: number, take: number): Promise<any[]>;
  countMealReports(where: Prisma.MealReportWhereInput): Promise<number>;
  deleteReport(user_id: string, meal_id: string): Promise<void>;
  findReport(user_id: string, meal_id: string): Promise<any | null>;

  // Sessions
  findUserSessions(user_id: string): Promise<any[]>;
  deleteUserSessions(user_id: string): Promise<{ count: number }>;

  // Ingredient types
  findIngredientTypes(where: Prisma.IngredientTypeWhereInput, skip: number, take: number): Promise<any[]>;
  countIngredientTypes(where: Prisma.IngredientTypeWhereInput): Promise<number>;
  findIngredientTypeById(id: string): Promise<any | null>;
  createIngredientType(name: string, description?: string): Promise<any>;
  updateIngredientType(id: string, name?: string, description?: string): Promise<any>;
  deleteIngredientType(id: string): Promise<void>;

  // Allergies
  findAllergies(where: Prisma.AllergyWhereInput, skip: number, take: number): Promise<any[]>;
  countAllergies(where: Prisma.AllergyWhereInput): Promise<number>;
  findAllergyById(id: string): Promise<any | null>;
  createAllergy(name: string, description?: string): Promise<any>;
  updateAllergy(id: string, name?: string, description?: string): Promise<any>;
  deleteAllergy(id: string): Promise<void>;

  // Unit conversions
  findUnitConversions(where: Prisma.UnitConversionWhereInput, skip: number, take: number): Promise<any[]>;
  countUnitConversions(where: Prisma.UnitConversionWhereInput): Promise<number>;
  findUnitConversionById(id: string): Promise<any | null>;
  createUnitConversion(from: string, to: string, factor: number): Promise<any>;
  updateUnitConversion(id: string, factor: number): Promise<any>;
  deleteUnitConversion(id: string): Promise<void>;

  // AI interactions
  findAIInteractions(where: Prisma.AIInteractionWhereInput, skip: number, take: number): Promise<any[]>;
  countAIInteractions(where: Prisma.AIInteractionWhereInput): Promise<number>;

  // Analytics
  getUserGrowth(since: Date, trunc: string): Promise<UserGrowthBucket[]>;
  getMealTypeDistribution(): Promise<MealTypeGroup[]>;

  // Per-user stats (parallel counts)
  getUserStatCounts(user_id: string): Promise<{
    total_meals: number;
    public_meals: number;
    total_logs: number;
    chat_sessions: number;
    ai_interactions: number;
    reported_interactions: number;
    meal_reports: number;
    favorites: number;
  }>;
  findUserCreatedAt(user_id: string): Promise<{ created_at: Date } | null>;
  findUserMealReports(user_id: string, skip: number, take: number): Promise<any[]>;
  countUserMealReports(user_id: string): Promise<number>;
  findUserAIReports(user_id: string, skip: number, take: number): Promise<any[]>;
  countUserAIReports(user_id: string): Promise<number>;
}
