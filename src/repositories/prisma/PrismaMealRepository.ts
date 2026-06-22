import {
  type PrismaClient,
  type MealPublicRequestStatus,
  Prisma,
  MealType,
} from "@prisma/client";
import type {
  CreateTagInput,
  UpdateTagInput,
} from "../../models/DTOs/meal.types";
import type {
  IMealRepository,
  MealIngredientCoverage,
} from "../interfaces/IMealRepository";

type IngredientContribution = {
  ingredient_id: string;
  quantity: number;
  unit: string;
  calories_contribution: number;
  protein_contribution: number;
  carb_contribution: number;
  fat_contribution: number;
};

export class PrismaMealRepository implements IMealRepository {
  constructor(private db: PrismaClient) {}

  findById(meal_id: string) {
    return this.db.meal.findUnique({
      where: { id: meal_id },
      include: {
        tags: { include: { tag: true } },
        ingredients: { include: { ingredient: true } },
        creator: { select: { id: true, role: true } },
        visibility: true,
        publicRequests: {
          orderBy: { requested_at: "desc" },
          take: 1,
          include: { rejector: { select: { id: true, email: true } } },
        },
      },
    });
  }

  findMany(params: {
    skip: number;
    take: number;
    search?: string;
    type?: string;
    tag?: string;
    user_id?: string;
  }) {
    const where: Prisma.MealWhereInput = {
      OR: [
        { visibility: { is_public: true } },
        ...(params.user_id ? [{ created_by: params.user_id }] : []),
      ],
      ...(params.search && {
        name: { contains: params.search, mode: "insensitive" },
      }),
      ...(params.type && { type: params.type as MealType }),
      ...(params.tag && {
        tags: {
          some: { tag: { name: { equals: params.tag, mode: "insensitive" } } },
        },
      }),
    };
    return this.db.meal.findMany({
      where,
      skip: params.skip,
      take: params.take,
      orderBy: { created_at: "desc" },
      include: {
        tags: { include: { tag: true } },
        ingredients: { include: { ingredient: true } },
        visibility: true,
        _count: { select: { favorites: true } },
      },
    });
  }

  count(params: {
    search?: string;
    type?: string;
    tag?: string;
    user_id?: string;
  }): Promise<number> {
    const where: Prisma.MealWhereInput = {
      OR: [
        { visibility: { is_public: true } },
        ...(params.user_id ? [{ created_by: params.user_id }] : []),
      ],
      ...(params.search && {
        name: { contains: params.search, mode: "insensitive" },
      }),
      ...(params.type && { type: params.type as MealType }),
      ...(params.tag && {
        tags: {
          some: { tag: { name: { equals: params.tag, mode: "insensitive" } } },
        },
      }),
    };
    return this.db.meal.count({ where });
  }

  async searchByIngredients(
    patterns: string[],
    skip: number,
    limit: number,
    user_id?: string,
    min_coverage = 0,
  ) {
    // If no patterns are provided, return an empty array early to avoid SQL syntax errors
    if (!patterns || patterns.length === 0) return [];

    return this.db.$queryRaw<MealIngredientCoverage[]>`
    WITH filtered_meals AS (
      SELECT 
        m.id AS meal_id,
        m.created_at,
        -- Count how many ingredients match the patterns
        COUNT(CASE WHEN i.name ILIKE ANY(ARRAY[${Prisma.join(patterns)}]) THEN 1 END)::float AS matched,
        -- Count total ingredients for this specific meal
        COUNT(mi.ingredient_id)::float AS total
      FROM "Meal" m
      JOIN "MealIngredient" mi ON m.id = mi.meal_id
      JOIN "Ingredient" i ON mi.ingredient_id = i.id
      LEFT JOIN "MealVisibility" mv ON m.id = mv.meal_id
      WHERE (mv.is_public = true OR (${user_id ?? null}::text IS NOT NULL AND m.created_by = ${user_id ?? null}::text))
      GROUP BY m.id, m.created_at
    ),
    calculated_coverage AS (
      SELECT 
        meal_id,
        created_at,
        matched,
        total,
        (matched / NULLIF(total, 0)) AS coverage_ratio
      FROM filtered_meals
    )
    SELECT 
      meal_id, 
      matched, 
      total, 
      coverage_ratio, 
      COUNT(*) OVER()::int AS total_count  -- Window function for pagination total
    FROM calculated_coverage
    WHERE coverage_ratio >= ${min_coverage}
    ORDER BY coverage_ratio DESC, created_at DESC 
    OFFSET ${skip} 
    LIMIT ${limit};
  `;
  }

  findByCreator(user_id: string, skip: number, take: number) {
    return this.db.meal.findMany({
      where: { created_by: user_id },
      skip,
      take,
      orderBy: { created_at: "desc" },
      include: {
        tags: { include: { tag: true } },
        ingredients: { include: { ingredient: true } },
        visibility: true,
        _count: { select: { favorites: true } },
      },
    });
  }

  countByCreator(user_id: string): Promise<number> {
    return this.db.meal.count({ where: { created_by: user_id } });
  }

  findManyByIds(ids: string[]) {
    return this.db.meal.findMany({
      where: { id: { in: ids } },
      include: {
        tags: { include: { tag: true } },
        ingredients: { include: { ingredient: true } },
        visibility: true,
        _count: { select: { favorites: true } },
      },
    });
  }

  findIngredientsByIds(ids: string[]) {
    return this.db.ingredient.findMany({
      where: { id: { in: ids } },
      include: { portions: { select: { unit: true, gram_weight: true } } },
    });
  }

  findUserById(user_id: string) {
    return this.db.user.findUnique({ where: { id: user_id } });
  }

  create(data: {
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
  }) {
    return this.db.meal.create({
      data: {
        name: data.name,
        description: data.description,
        type: data.type,
        protein_grams: data.protein_grams,
        carb_grams: data.carb_grams,
        fat_grams: data.fat_grams,
        serving_size: data.serving_size,
        serving_unit: data.serving_unit,
        estimated_time_to_prepare_min: data.estimated_time_to_prepare_min,
        recipe_instructions: data.recipe_instructions,
        creator: { connect: { id: data.user_id } },
        visibility: {
          create: {
            is_public: data.is_admin ? (data.is_public ?? true) : false,
            is_approved: data.is_admin,
          },
        },
        ...(data.ingredients.length && {
          ingredients: {
            create: data.ingredients.map((ing) => ({
              quantity: ing.quantity,
              unit: ing.unit,
              calories_contribution: ing.calories_contribution,
              protein_contribution: ing.protein_contribution,
              carb_contribution: ing.carb_contribution,
              fat_contribution: ing.fat_contribution,
              ingredient: { connect: { id: ing.ingredient_id } },
            })),
          },
        }),
        ...(data.tag_ids.length && {
          tags: {
            create: data.tag_ids.map((tag_id) => ({
              tag: { connect: { id: tag_id } },
            })),
          },
        }),
      },
      include: { visibility: true },
    });
  }

  update(
    meal_id: string,
    data: {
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
    },
  ) {
    return this.db.$transaction(async (tx) => {
      let ingredientUpdate = {};
      if (data.ingredients !== undefined) {
        ingredientUpdate = {
          ...(data.protein_grams === undefined && {
            protein_grams: data.ingredients.reduce(
              (s, i) => s + i.protein_contribution,
              0,
            ),
          }),
          ...(data.carb_grams === undefined && {
            carb_grams: data.ingredients.reduce(
              (s, i) => s + i.carb_contribution,
              0,
            ),
          }),
          ...(data.fat_grams === undefined && {
            fat_grams: data.ingredients.reduce(
              (s, i) => s + i.fat_contribution,
              0,
            ),
          }),
          ingredients: {
            deleteMany: { meal_id },
            create: data.ingredients.map((ing) => ({
              quantity: ing.quantity,
              unit: ing.unit,
              calories_contribution: ing.calories_contribution,
              protein_contribution: ing.protein_contribution,
              carb_contribution: ing.carb_contribution,
              fat_contribution: ing.fat_contribution,
              ingredient: { connect: { id: ing.ingredient_id } },
            })),
          },
        };
      }

      let tagUpdate = {};
      if (data.tag_ids !== undefined) {
        tagUpdate = {
          tags: {
            deleteMany: { meal_id },
            create: data.tag_ids.map((tag_id) => ({
              tag: { connect: { id: tag_id } },
            })),
          },
        };
      }

      return tx.meal.update({
        where: { id: meal_id },
        data: {
          ...(data.name !== undefined && { name: data.name }),
          ...(data.description !== undefined && {
            description: data.description,
          }),
          ...(data.type !== undefined && { type: data.type }),
          ...(data.protein_grams !== undefined && {
            protein_grams: data.protein_grams,
          }),
          ...(data.carb_grams !== undefined && { carb_grams: data.carb_grams }),
          ...(data.fat_grams !== undefined && { fat_grams: data.fat_grams }),
          ...(data.serving_size !== undefined && {
            serving_size: data.serving_size,
          }),
          ...(data.serving_unit !== undefined && {
            serving_unit: data.serving_unit,
          }),
          ...(data.estimated_time_to_prepare_min !== undefined && {
            estimated_time_to_prepare_min: data.estimated_time_to_prepare_min,
          }),
          ...(data.recipe_instructions !== undefined && {
            recipe_instructions: data.recipe_instructions,
          }),
          ...(data.is_public !== undefined &&
            data.is_admin && {
              visibility: {
                upsert: {
                  create: { is_public: data.is_public },
                  update: { is_public: data.is_public },
                },
              },
            }),
          ...ingredientUpdate,
          ...tagUpdate,
        },
        include: { visibility: true },
      });
    });
  }

  async delete(meal_id: string): Promise<void> {
    await this.db.meal.delete({ where: { id: meal_id } });
  }

  updateImageKey(meal_id: string, key: string | null) {
    return this.db.meal.update({
      where: { id: meal_id },
      data: { image_key: key },
    });
  }

  async approveMeal(params: {
    meal_id: string;
    is_public: boolean;
    is_approved: boolean;
    admin_id: string;
    rejection_reason?: string;
    pending_request_id?: string;
  }) {
    const [visibility] = await Promise.all([
      this.db.mealVisibility.upsert({
        where: { meal_id: params.meal_id },
        create: {
          meal_id: params.meal_id,
          is_public: params.is_public,
          is_approved: params.is_public ? params.is_approved : false,
        },
        update: {
          is_public: params.is_public,
          is_approved: params.is_public ? params.is_approved : false,
        },
      }),
      params.pending_request_id &&
        this.db.mealPublicRequest.update({
          where: { id: params.pending_request_id },
          data: params.is_public
            ? { status: "APPROVED" as MealPublicRequestStatus }
            : {
                status: "REJECTED" as MealPublicRequestStatus,
                rejected_at: new Date(),
                rejected_by: params.admin_id,
                rejection_reason: params.rejection_reason ?? null,
              },
        }),
    ]);
    return visibility;
  }

  findActivePublicRequest(meal_id: string) {
    return this.db.mealPublicRequest.findFirst({
      where: {
        meal_id,
        status: {
          in: ["PENDING_AUTO", "PENDING_ADMIN"] as MealPublicRequestStatus[],
        },
      },
    });
  }

  createPublicRequest(
    meal_id: string,
    user_id: string,
    status: MealPublicRequestStatus,
  ) {
    return this.db.mealPublicRequest.create({
      data: { meal_id, requested_by: user_id, status },
      select: {
        id: true,
        status: true,
        requested_at: true,
        meal: { select: { id: true, name: true } },
      },
    });
  }

  getMealForApprovalPublish(meal_id: string) {
    return this.db.meal.findUnique({
      where: { id: meal_id },
      include: {
        ingredients: { select: { ingredient: { select: { name: true } } } },
        tags: { select: { tag: { select: { name: true } } } },
      },
    });
  }

  // Favorites
  getUserFavorites(user_id: string) {
    return this.db.favoriteMeal.findMany({
      where: { user_id },
      select: { meal_id: true, created_at: true },
    });
  }

  addFavorite(user_id: string, meal_id: string) {
    return this.db.favoriteMeal.create({ data: { user_id, meal_id } });
  }

  async removeFavorite(user_id: string, meal_id: string): Promise<void> {
    await this.db.favoriteMeal.delete({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
  }

  // Notes
  getNote(user_id: string, meal_id: string) {
    return this.db.mealNote.findUnique({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
  }

  upsertNote(user_id: string, meal_id: string, note: string) {
    return this.db.mealNote.upsert({
      where: { user_id_meal_id: { user_id, meal_id } },
      create: { meal_id, user_id, note },
      update: { note },
    });
  }

  async deleteNote(user_id: string, meal_id: string): Promise<void> {
    await this.db.mealNote.delete({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
  }

  // User history
  getUserHistory(user_id: string, skip: number, take: number) {
    return this.db.dailyLogMeal.findMany({
      where: { daily_log: { user_id } },
      include: { meal: true, daily_log: { select: { date: true } } },
      orderBy: { daily_log: { date: "desc" } },
      skip,
      take,
    });
  }

  countUserHistory(user_id: string): Promise<number> {
    return this.db.dailyLogMeal.count({ where: { daily_log: { user_id } } });
  }

  // Tags
  findTag(tag_id: string) {
    return this.db.tag.findUnique({ where: { id: tag_id } });
  }

  findTags(skip: number, take: number, search?: string) {
    const where: Prisma.TagWhereInput = {
      name: { contains: search, mode: "insensitive" },
    };
    return this.db.tag.findMany({ where, take, skip });
  }

  countTags(search?: string): Promise<number> {
    return this.db.tag.count({
      where: { name: { contains: search, mode: "insensitive" } },
    });
  }

  createTag(data: CreateTagInput) {
    return this.db.tag.create({
      data: { name: data.name, description: data.description },
    });
  }
  updateTag(tag_id: string, data: UpdateTagInput) {
    return this.db.tag.update({ where: { id: tag_id }, data });
  }
  async deleteTag(tag_id: string): Promise<void> {
    await this.db.tag.delete({ where: { id: tag_id } });
  }

  getOwnerId(id: string): Promise<string | null | undefined> {
    return this.db.meal
      .findUnique({ where: { id }, select: { created_by: true } })
      .then((r) => (r === null ? undefined : r.created_by));
  }
}
