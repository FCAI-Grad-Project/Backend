import type { PrismaClient, Ingredient, Prisma } from "@prisma/client";
import type {
  CreateIngredientInput,
  UpdateIngredientInput,
  CreatePortionInput,
  UpdatePortionInput,
} from "../../models/DTOs/ingredient.types";
import type { IIngredientRepository } from "../interfaces/IIngredientRepository";

export class PrismaIngredientRepository implements IIngredientRepository {
  constructor(private db: PrismaClient) {}

  findById(id: string) {
    return this.db.ingredient.findUnique({
      where: { id },
      include: { type: true, portions: true },
    });
  }

  findByBarcode(barcode: string) {
    return this.db.ingredient.findUnique({
      where: { barcode },
      include: { type: true, portions: true },
    });
  }

  findMany(params: {
    skip: number;
    take: number;
    search?: string;
    type?: string;
  }) {
    const where: Prisma.IngredientWhereInput = {
      ...(params.search && {
        name: { contains: params.search, mode: "insensitive" },
      }),
      ...(params.type && {
        type: { name: { contains: params.type, mode: "insensitive" } },
      }),
    };
    return this.db.ingredient.findMany({
      where,
      skip: params.skip,
      take: params.take,
      include: { type: true, portions: true },
    });
  }

  count(params: { search?: string; type?: string }): Promise<number> {
    const where: Prisma.IngredientWhereInput = {
      ...(params.search && {
        name: { contains: params.search, mode: "insensitive" },
      }),
      ...(params.type && {
        type: { name: { contains: params.type, mode: "insensitive" } },
      }),
    };
    return this.db.ingredient.count({ where });
  }

  create(data: CreateIngredientInput, creator: string) {
    const { alternative_ids, ...ingredientData } = data;
    return this.db.ingredient.create({
      data: {
        ...ingredientData,
        created_by: creator,
        ...(alternative_ids?.length && {
          alternatives: {
            create: alternative_ids.map((alt_id) => ({
              alt_ingredient_id: alt_id,
            })),
          },
        }),
      },
      include: {
        type: true,
        portions: true,
        alternatives: { include: { alt_ingredient: true } },
      },
    });
  }

  update(id: string, data: UpdateIngredientInput) {
    const { alternative_ids, ...ingredientData } = data;
    return this.db.ingredient.update({
      where: { id },
      data: {
        ...ingredientData,
        ...(alternative_ids && {
          alternatives: {
            deleteMany: { ingredient_id: id },
            ...(alternative_ids.length && {
              create: alternative_ids.map((alt_id) => ({
                alt_ingredient_id: alt_id,
              })),
            }),
          },
        }),
      },
      include: {
        type: true,
        portions: true,
        alternatives: { include: { alt_ingredient: true } },
      },
    });
  }

  delete(id: string): Promise<Ingredient> {
    return this.db.ingredient.delete({ where: { id } });
  }

  updateImageKey(id: string, key: string | null) {
    return this.db.ingredient.update({
      where: { id },
      data: { image_key: key },
      include: { type: true, portions: true },
    });
  }

  findAlternatives(id: string) {
    return this.db.ingredientAlternative.findMany({
      where: { ingredient_id: id },
      select: { alt_ingredient: true },
    });
  }

  findManyByIds(ids: string[]) {
    return this.db.ingredient.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
  }

  async createAlternativePairs(
    pairs: Array<{ ingredient_id: string; alt_ingredient_id: string }>,
  ): Promise<void> {
    await this.db.$transaction(
      pairs.map((pair) =>
        this.db.ingredientAlternative.upsert({
          where: { ingredient_id_alt_ingredient_id: pair },
          create: pair,
          update: {},
        }),
      ),
    );
  }

  async deleteAlternativePair(id: string, alt_id: string): Promise<void> {
    await this.db.$transaction([
      this.db.ingredientAlternative.deleteMany({
        where: { ingredient_id: id, alt_ingredient_id: alt_id },
      }),
      this.db.ingredientAlternative.deleteMany({
        where: { ingredient_id: alt_id, alt_ingredient_id: id },
      }),
    ]);
  }

  getUserFavorites(user_id: string) {
    return this.db.favoriteIngredient.findMany({
      where: { user_id },
      select: { ingredient_id: true },
    });
  }

  async upsertFavorite(user_id: string, ingredient_id: string): Promise<void> {
    await this.db.favoriteIngredient.upsert({
      where: { user_id_ingredient_id: { user_id, ingredient_id } },
      create: { user_id, ingredient_id },
      update: {},
    });
  }

  async deleteFavorite(user_id: string, ingredient_id: string): Promise<void> {
    await this.db.favoriteIngredient.delete({
      where: { user_id_ingredient_id: { user_id, ingredient_id } },
    });
  }

  getHistory(user_id: string, skip: number, take: number) {
    return this.db.dailyLogIngredient.findMany({
      where: { daily_log: { user_id } },
      include: {
        ingredient: { include: { type: true, portions: true } },
        daily_log: { select: { date: true } },
      },
      orderBy: { daily_log: { date: "desc" } },
      skip,
      take,
    });
  }

  countHistory(user_id: string): Promise<number> {
    return this.db.dailyLogIngredient.count({
      where: { daily_log: { user_id } },
    });
  }

  getOwnerId(id: string): Promise<string | null | undefined> {
    return this.db.ingredient
      .findUnique({ where: { id }, select: { created_by: true } })
      .then((r) => (r === null ? undefined : r.created_by));
  }

  findPortions(ingredient_id: string) {
    return this.db.ingredientPortion.findMany({
      where: { ingredient_id },
      orderBy: { unit: "asc" },
    });
  }

  findPortionById(portion_id: string) {
    return this.db.ingredientPortion.findUnique({ where: { id: portion_id } });
  }

  createPortion(ingredient_id: string, data: CreatePortionInput) {
    return this.db.ingredientPortion.create({
      data: { ingredient_id, unit: data.unit, gram_weight: data.gram_weight },
    });
  }

  updatePortion(portion_id: string, data: UpdatePortionInput) {
    return this.db.ingredientPortion.update({
      where: { id: portion_id },
      data,
    });
  }

  async deletePortion(portion_id: string): Promise<void> {
    await this.db.ingredientPortion.delete({ where: { id: portion_id } });
  }
}
