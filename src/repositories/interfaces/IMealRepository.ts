import type { Meal, MealNote, MealTag, Tag, Prisma } from "@prisma/client";
import type {
  MealType,
  MealPublicRequestStatus,
  Role,
} from "../../models/enums";
import type {
  CreateMealInput,
  UpdateMealInput,
  CreateTagInput,
  UpdateTagInput,
} from "../../models/DTOs/meal.types";

export type MealWithDetails = Prisma.MealGetPayload<{
  include: {
    tags: { include: { tag: true } };
    ingredients: { include: { ingredient: true } };
    creator: { select: { id: true; role: true } };
    visibility: true;
    publicRequests: {
      orderBy: { requested_at: "desc" };
      take: 1;
      include: { rejector: { select: { id: true; email: true } } };
    };
  };
}>;

export type MealWithVisibility = Prisma.MealGetPayload<{
  include: { visibility: true };
}>;

export type MealListItem = Prisma.MealGetPayload<{
  include: {
    tags: { include: { tag: true } };
    ingredients: { include: { ingredient: true } };
    visibility: true;
    _count: { select: { favorites: true } };
  };
}>;

export type MealWithIngredientsAndTags = Prisma.MealGetPayload<{
  include: {
    ingredients: { include: { ingredient: true } };
    tags: { include: { tag: true } };
  };
}>;

export type MealForApprovalPublish = Prisma.MealGetPayload<{
  include: {
    ingredients: { select: { ingredient: { select: { name: true } } } };
    tags: { select: { tag: { select: { name: true } } } };
  };
}>;

export type MealIngredientCoverage = {
  meal_id: string;
  coverage_ratio: number;
  matched: number;
  total: number;
  total_count: number;
};

export type MealQueryParams = {
  skip: number;
  take: number;
  search?: string;
  type?: string;
  tag?: string;
  user_id?: string;
};

export type IngredientContribution = {
  ingredient_id: string;
  quantity: number;
  unit: string;
  calories_contribution: number;
  protein_contribution: number;
  carb_contribution: number;
  fat_contribution: number;
};

export type CreateMealData = {
  name: string;
  description?: string;
  type: MealType;
  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
  serving_size: number;
  serving_unit: string;
  estimated_time_to_prepare_min: number;
  recipe_instructions?: string;
  user_id: string;
  is_public: boolean;
  is_admin: boolean;
  ingredients: IngredientContribution[];
  tag_ids: string[];
};

export type UpdateMealData = {
  name?: string;
  description?: string;
  type?: MealType;
  protein_grams?: number;
  carb_grams?: number;
  fat_grams?: number;
  serving_size?: number;
  serving_unit?: string;
  estimated_time_to_prepare_min?: number;
  recipe_instructions?: string;
  is_public?: boolean;
  is_admin: boolean;
  ingredients?: IngredientContribution[];
  tag_ids?: string[];
};

export type HistoryEntry = {
  meal: Meal | null;
  daily_log: { date: Date };
  id: string;
  meal_id: string | null;
  meal_type: string;
  portion_multiplier: number;
  created_at: Date;
};

export interface IMealRepository {
  // Meal queries
  findById(meal_id: string): Promise<MealWithDetails | null>;
  findMany(params: MealQueryParams): Promise<MealListItem[]>;
  count(params: Omit<MealQueryParams, "skip" | "take">): Promise<number>;
  findByCreator(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<MealListItem[]>;
  countByCreator(user_id: string): Promise<number>;
  searchByIngredients(
    patterns: string[],
    skip: number,
    limit: number,
    user_id?: string,
    min_coverage?: number,
  ): Promise<MealIngredientCoverage[]>;
  findManyByIds(ids: string[]): Promise<MealListItem[]>;

  // Meal mutations
  create(data: CreateMealData): Promise<MealWithVisibility>;
  update(meal_id: string, data: UpdateMealData): Promise<MealWithVisibility>;
  delete(meal_id: string): Promise<void>;
  updateImageKey(meal_id: string, key: string | null): Promise<Meal>;
  approveMeal(params: {
    meal_id: string;
    is_public: boolean;
    is_approved: boolean;
    admin_id: string;
    rejection_reason?: string;
    pending_request_id?: string;
  }): Promise<{ is_public: boolean; is_approved: boolean; updated_at: Date }>;

  // Public request
  findActivePublicRequest(
    meal_id: string,
  ): Promise<{ id: string; status: MealPublicRequestStatus } | null>;
  createPublicRequest(
    meal_id: string,
    user_id: string,
    status: MealPublicRequestStatus,
  ): Promise<{
    id: string;
    status: MealPublicRequestStatus;
    requested_at: Date;
    meal: { id: string; name: string };
  }>;
  getMealForApprovalPublish(
    meal_id: string,
  ): Promise<MealForApprovalPublish | null>;

  // Favorites
  getUserFavorites(
    user_id: string,
  ): Promise<Array<{ meal_id: string; created_at: Date }>>;
  addFavorite(
    user_id: string,
    meal_id: string,
  ): Promise<{ user_id: string; meal_id: string }>;
  removeFavorite(user_id: string, meal_id: string): Promise<void>;

  // Notes
  getNote(user_id: string, meal_id: string): Promise<MealNote | null>;
  upsertNote(user_id: string, meal_id: string, note: string): Promise<MealNote>;
  deleteNote(user_id: string, meal_id: string): Promise<void>;

  // User history (from daily logs)
  getUserHistory(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<HistoryEntry[]>;
  countUserHistory(user_id: string): Promise<number>;

  // Tags
  findTag(tag_id: string): Promise<Tag | null>;
  findTags(skip: number, take: number, search?: string): Promise<Tag[]>;
  countTags(search?: string): Promise<number>;
  createTag(data: CreateTagInput): Promise<Tag>;
  updateTag(tag_id: string, data: UpdateTagInput): Promise<Tag>;
  deleteTag(tag_id: string): Promise<void>;

  // Used during meal create/update to validate and compute nutrition contributions
  findIngredientsByIds(ids: string[]): Promise<
    Array<{
      id: string;
      calories_per_100g: number;
      protein_per_100g: number;
      carbs_per_100g: number;
      fat_per_100g: number;
      portions: { unit: string; gram_weight: number }[];
    }>
  >;
  findUserById(user_id: string): Promise<{ id: string; role: Role } | null>;
  getOwnerId(id: string): Promise<string | null | undefined>;
}
