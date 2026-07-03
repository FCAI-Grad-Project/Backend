import type { Ingredient, IngredientPortion, Prisma } from "@prisma/client";
import type {
  CreateIngredientInput,
  UpdateIngredientInput,
  CreatePortionInput,
  UpdatePortionInput,
} from "../../models/DTOs/ingredient.types";

export type IngredientWithType = Prisma.IngredientGetPayload<{
  include: { type: true; portions: true };
}>;

export type IngredientWithDetails = Prisma.IngredientGetPayload<{
  include: {
    type: true;
    portions: true;
    alternatives: { include: { alt_ingredient: true } };
  };
}>;

export type IngredientHistoryEntry = {
  ingredient: IngredientWithType | null;
  daily_log: { date: Date };
  id: string;
  ingredient_id: string | null;
  type: string;
  quantity: number;
  unit: string;
  created_at: Date;
};

export interface IIngredientRepository {
  findById(id: string): Promise<IngredientWithType | null>;
  findByBarcode(barcode: string): Promise<IngredientWithType | null>;
  findMany(params: {
    skip: number;
    take: number;
    search?: string;
    type?: string;
  }): Promise<IngredientWithType[]>;
  count(params: { search?: string; type?: string }): Promise<number>;
  create(data: CreateIngredientInput, creator: string): Promise<IngredientWithDetails>;
  update(id: string, data: UpdateIngredientInput): Promise<IngredientWithDetails>;
  delete(id: string): Promise<Ingredient>;
  findAlternatives(id: string): Promise<Array<{ alt_ingredient: Ingredient }>>;
  findManyByIds(ids: string[]): Promise<Array<{ id: string }>>;
  createAlternativePairs(
    pairs: Array<{ ingredient_id: string; alt_ingredient_id: string }>,
  ): Promise<void>;
  deleteAlternativePair(id: string, alt_id: string): Promise<void>;
  updateImageKey(id: string, key: string | null): Promise<IngredientWithType>;
  getUserFavorites(user_id: string): Promise<Array<{ ingredient_id: string }>>;
  upsertFavorite(user_id: string, ingredient_id: string): Promise<void>;
  deleteFavorite(user_id: string, ingredient_id: string): Promise<void>;
  getHistory(user_id: string, skip: number, take: number): Promise<IngredientHistoryEntry[]>;
  countHistory(user_id: string): Promise<number>;
  getRecentDistinct(user_id: string, limit: number): Promise<Array<IngredientWithType & { last_used: Date }>>;
  getOwnerId(id: string): Promise<string | null | undefined>;

  // Portions (measurable units per ingredient)
  findPortions(ingredient_id: string): Promise<IngredientPortion[]>;
  findPortionById(portion_id: string): Promise<IngredientPortion | null>;
  createPortion(
    ingredient_id: string,
    data: CreatePortionInput,
  ): Promise<IngredientPortion>;
  updatePortion(
    portion_id: string,
    data: UpdatePortionInput,
  ): Promise<IngredientPortion>;
  deletePortion(portion_id: string): Promise<void>;
}
