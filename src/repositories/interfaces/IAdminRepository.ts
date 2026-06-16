import type { AccountStatus, Role } from "../../models/enums";
import type { AuditAction } from "@prisma/client";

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

export type UserFilter = {
  search?: string;
  role?: Role;
  status?: AccountStatus;
  created_after?: Date;
  ids?: string[];
};

export type MealFilter = {
  search?: string;
  type?: string;
  is_approved?: boolean;
  is_public?: boolean;
  /** "has_pending" = some PENDING_AUTO or PENDING_ADMIN; "no_pending" = none; "pending_admin" = some PENDING_ADMIN only */
  public_request?: "has_pending" | "no_pending" | "pending_admin";
  created_after?: Date;
};

export type MealReportFilter = {
  meal_id?: string;
};

export type AIInteractionFilter = {
  user_id?: string;
  is_reported?: boolean;
};

export type NameSearchFilter = {
  search?: string;
};

export type AuditLogFilter = {
  action?: AuditAction;
  search?: string;
};

export type AuditLogInput = {
  admin_id: string;
  action: AuditAction;
  resource_type: string;
  resource_id?: string;
  resource_label?: string;
  ip?: string;
};

export type EmailHistoryInput = {
  subject: string;
  target: string;
  recipient_count: number;
  created_by?: string;
};

export type DateCountBucket = { date: Date; count: bigint };

export interface IAdminRepository {
  // Users
  findUsers(
    filter: UserFilter,
    skip: number,
    take: number,
  ): Promise<AdminUserListItem[]>;
  countUsers(filter: UserFilter): Promise<number>;
  findUserById(user_id: string): Promise<any | null>;
  updateUserStatus(user_id: string, status: AccountStatus): Promise<any>;
  updateUserRole(user_id: string, role: Role): Promise<any>;
  deleteUser(user_id: string): Promise<void>;
  findUserEmail(user_id: string): Promise<{ email: string } | null>;
  findUserByEmail(email: string): Promise<{ id: string } | null>;
  createUser(data: {
    email: string;
    hashed_password: string;
    role: Role;
    account_status: AccountStatus;
  }): Promise<{
    id: string;
    email: string;
    role: Role;
    account_status: AccountStatus;
    created_at: Date;
  }>;

  // Meals (admin view)
  findMeals(filter: MealFilter, skip: number, take: number): Promise<any[]>;
  countMeals(filter: MealFilter): Promise<number>;
  findMealById(meal_id: string): Promise<{ id: string; name: string } | null>;
  findMealForDelete(
    meal_id: string,
  ): Promise<{ id: string; name: string; image_key: string | null } | null>;
  deleteMeal(meal_id: string): Promise<void>;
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
  findMealReports(
    filter: MealReportFilter,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countMealReports(filter: MealReportFilter): Promise<number>;
  deleteReport(user_id: string, meal_id: string): Promise<void>;
  resolveReport(
    user_id: string,
    meal_id: string,
    admin_id: string,
  ): Promise<void>;
  findReport(user_id: string, meal_id: string): Promise<any | null>;

  // Sessions
  findUserSessions(user_id: string): Promise<any[]>;
  deleteUserSessions(user_id: string): Promise<{ count: number }>;

  // Ingredient types
  findIngredientTypes(
    filter: NameSearchFilter,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countIngredientTypes(filter: NameSearchFilter): Promise<number>;
  findIngredientTypeById(id: string): Promise<any | null>;
  createIngredientType(name: string, description?: string): Promise<any>;
  updateIngredientType(
    id: string,
    name?: string,
    description?: string,
  ): Promise<any>;
  deleteIngredientType(id: string): Promise<void>;

  // Allergies
  findAllergies(
    filter: NameSearchFilter,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countAllergies(filter: NameSearchFilter): Promise<number>;
  findAllergyById(id: string): Promise<any | null>;
  createAllergy(name: string, description?: string): Promise<any>;
  updateAllergy(id: string, name?: string, description?: string): Promise<any>;
  deleteAllergy(id: string): Promise<void>;

  // AI interactions
  findAIInteractions(
    filter: AIInteractionFilter,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countAIInteractions(filter: AIInteractionFilter): Promise<number>;

  // Analytics
  getUserGrowth(since: Date, trunc: string): Promise<UserGrowthBucket[]>;
  getMealTypeDistribution(): Promise<MealTypeGroup[]>;
  getDailyActive(since: Date): Promise<DateCountBucket[]>;
  getPublicMealsCreated(since: Date): Promise<DateCountBucket[]>;
  getTopReportedMeals(
    limit: number,
  ): Promise<{ name: string; report_count: number }[]>;

  // Audit log
  createAuditLog(entry: AuditLogInput): Promise<void>;
  findAuditLogs(
    filter: AuditLogFilter,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countAuditLogs(filter: AuditLogFilter): Promise<number>;

  // Email history
  createEmailHistory(entry: EmailHistoryInput): Promise<void>;
  findEmailHistory(skip: number, take: number): Promise<any[]>;
  countEmailHistory(): Promise<number>;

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
  findUserMealReports(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countUserMealReports(user_id: string): Promise<number>;
  findUserAIReports(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<any[]>;
  countUserAIReports(user_id: string): Promise<number>;

  // Broadcast helpers
  findUserIdsByFilter(
    filter: UserFilter,
  ): Promise<{ id: string; email: string }[]>;

  // Global counts for stats
  countIngredients(): Promise<number>;
  countDailyLogs(): Promise<number>;
  countChatSessions(): Promise<number>;

  // Full meal detail for admin review
  findMealDetail(meal_id: string): Promise<any | null>;
}
