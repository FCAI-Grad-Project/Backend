import { Prisma, Role, type MealType } from "@prisma/client";
import { db } from "../../lib/db";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import type {
  CreateMealInput,
  CreateTagInput,
  UpdateMealInput,
  UpdateTagInput,
} from "../../models/DTOs/meal.types";
import {
  deleteFromStorage,
  getPresignedUrl,
  MEAL_BUCKET,
  uploadToStorage,
} from "../../lib/s3";

async function transformMeal(meal: any) {
  const { image_key, ...rest } = meal;
  return {
    ...rest,
    image_url: image_key ? await getPresignedUrl(image_key, MEAL_BUCKET) : null,
  };
}

async function transformMeals(meals: any[]) {
  return Promise.all(meals.map(transformMeal));
}

export class MealService {
  async get_meal_by_id(
    meal_id: string,
    requester_id?: string,
    requester_role?: string,
  ) {
    const meal = await db.meal.findUnique({
      where: { id: meal_id },
      include: {
        tags: {
          include: {
            tag: true,
          },
        },
        ingredients: {
          include: {
            ingredient: true,
          },
        },
        creator: {
          select: {
            id: true,
            role: true,
          },
        },
      },
    });

    if (!meal) return null;

    if (!meal.is_public) {
      const isOwner = requester_id && meal.created_by === requester_id;
      const isAdmin = requester_role === Role.ADMIN;
      if (!isOwner && !isAdmin) {
        throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
      }
    }

    return await transformMeal(meal);
  }

  async request_public(meal_id: string, user_id: string) {
    const meal = await db.meal.findUnique({ where: { id: meal_id } });
    if (!meal) throw new AppError("Meal not found", StatusCodes.NOT_FOUND);

    if (meal.created_by !== user_id) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }
    if (meal.is_public && meal.is_approved) {
      throw new AppError("Meal is already public", StatusCodes.BAD_REQUEST);
    }
    if (meal.is_public_requested) {
      throw new AppError(
        "Public request is already pending",
        StatusCodes.BAD_REQUEST,
      );
    }

    return db.meal.update({
      where: { id: meal_id },
      data: { is_public_requested: true, is_public_rejected: false },
      select: {
        id: true,
        name: true,
        is_public: true,
        is_approved: true,
        is_public_requested: true,
        is_public_rejected: true,
      },
    });
  }

  async get_meals(
    page: number = 1,
    limit: number = 10,
    search?: string,
    type?: string,
    tag?: string,
    user_id?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealWhereInput = {
      OR: [
        { is_public: true },
        ...(user_id ? [{ created_by: user_id }] : []),
      ],
      ...(search && {
        name: { contains: search, mode: "insensitive" },
      }),
      ...(type && {
        type: type as MealType,
      }),
      ...(tag && {
        tags: {
          some: {
            tag: { name: { equals: tag, mode: "insensitive" } },
          },
        },
      }),
    };

    const [meals, total] = await Promise.all([
      db.meal.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { created_at: "desc" },
        include: {
          tags: { include: { tag: true } },
          ingredients: { include: { ingredient: true } },
          _count: { select: { favorites: true } },
        },
      }),
      db.meal.count({ where }),
    ]);

    return {
      meals: await transformMeals(meals),
      meta: {
        total,
        page: Number(page),
        limit: Number(limit),
        total_pages: Math.ceil(total / Number(limit)),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async search_meals_by_ingredients(
    ingredients: string[],
    page: number = 1,
    limit: number = 10,
    min_coverage: number = 0,
    user_id?: string,
  ) {
    const skip = (page - 1) * limit;
    const patterns = ingredients.map((i) => `%${i}%`);

    // For each meal, compute how many of its ingredients match any of the
    // provided terms (ILIKE partial match). Coverage = matched / total.
    const ranked = await db.$queryRaw<
      Array<{
        meal_id: string;
        coverage_ratio: number;
        matched: number;
        total: number;
      }>
    >`
      WITH matched_ingredients AS (
        SELECT
          mi.meal_id,
          CASE WHEN i.name ILIKE ANY(ARRAY[${Prisma.join(patterns)}]) THEN 1 ELSE 0 END AS is_matched
        FROM "MealIngredient" mi
        JOIN "Ingredient" i ON mi.ingredient_id = i.id
      ),
      meal_coverage AS (
        SELECT
          m.id          AS meal_id,
          m.created_at,
          SUM(mi2.is_matched)::float                                     AS matched,
          COUNT(*)::float                                                 AS total,
          SUM(mi2.is_matched)::float / NULLIF(COUNT(*)::float, 0)       AS coverage_ratio
        FROM "Meal" m
        JOIN matched_ingredients mi2 ON m.id = mi2.meal_id
        WHERE m.is_public = true
           OR (${user_id ?? null}::text IS NOT NULL AND m.created_by = ${user_id ?? null}::text)
        GROUP BY m.id, m.created_at
        HAVING SUM(mi2.is_matched)::float / NULLIF(COUNT(*)::float, 0) >= ${min_coverage}
      )
      SELECT meal_id, matched, total, coverage_ratio
      FROM meal_coverage
      ORDER BY coverage_ratio DESC, created_at DESC
    `;

    const total = ranked.length;
    const pageIds = ranked.slice(skip, skip + limit).map((r) => r.meal_id);
    const coverageMap = new Map(
      ranked.map((r) => [r.meal_id, r.coverage_ratio]),
    );

    const meals = await db.meal.findMany({
      where: { id: { in: pageIds } },
      include: {
        tags: { include: { tag: true } },
        ingredients: { include: { ingredient: true } },
        _count: { select: { favorites: true } },
      },
    });

    // Re-sort to match coverage ranking order (findMany doesn't preserve IN order)
    const sorted = pageIds
      .map((id) => meals.find((m) => m.id === id)!)
      .map((meal) => ({ ...meal, coverage_ratio: coverageMap.get(meal.id) }));

    return {
      meals: await transformMeals(sorted),
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async create_meal(meal: CreateMealInput, user_id: string) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) throw new AppError("User not found", StatusCodes.NOT_FOUND);

    const isAdmin = user.role === "ADMIN";

    // Pre-fetch ingredients for contribution calculations
    const ingredientIds = meal.ingredients?.map((i) => i.ingredient_id) ?? [];
    const ingredientRecords = ingredientIds.length
      ? await db.ingredient.findMany({ where: { id: { in: ingredientIds } } })
      : [];
    const ingredientMap = new Map(ingredientRecords.map((i) => [i.id, i]));

    // Validate all ingredient IDs exist before writing
    for (const ing of meal.ingredients ?? []) {
      if (!ingredientMap.has(ing.ingredient_id)) {
        throw new AppError(
          `Ingredient ${ing.ingredient_id} not found`,
          StatusCodes.UNPROCESSABLE_ENTITY,
        );
      }
    }

    // Calculate ingredient contributions as fallback for any macro not explicitly provided
    let calc_protein = 0,
      calc_carb = 0,
      calc_fat = 0;
    for (const ing of meal.ingredients ?? []) {
      const record = ingredientMap.get(ing.ingredient_id)!;
      const factor = ing.quantity / 100;
      calc_protein += record.protein_per_100g * factor;
      calc_carb += record.carbs_per_100g * factor;
      calc_fat += record.fat_per_100g * factor;
    }
    const protein_grams = meal.protein_grams ?? calc_protein;
    const carb_grams = meal.carb_grams ?? calc_carb;
    const fat_grams = meal.fat_grams ?? calc_fat;

    return db.meal.create({
      data: {
        name: meal.name,
        description: meal.description,
        type: meal.type,
        protein_grams,
        carb_grams,
        fat_grams,
        serving_size: meal.serving_size,
        serving_unit: meal.serving_unit,
        estimated_time_to_prepare_min: meal.estimated_time_to_prepare_min,
        recipe_instructions: meal.recipe_instructions,
        is_public: isAdmin ? (meal.is_public ?? true) : false,
        is_approved: isAdmin,
        creator: { connect: { id: user_id } },

        ...(meal.ingredients?.length && {
          ingredients: {
            create: meal.ingredients.map((ing) => {
              const record = ingredientMap.get(ing.ingredient_id)!;
              const factor = ing.quantity / 100;
              return {
                quantity: ing.quantity,
                unit: ing.unit,
                calories_contribution: record.calories_per_100g * factor,
                protein_contribution: record.protein_per_100g * factor,
                carb_contribution: record.carbs_per_100g * factor,
                fat_contribution: record.fat_per_100g * factor,
                ingredient: { connect: { id: ing.ingredient_id } },
              };
            }),
          },
        }),

        ...(meal.tag_ids?.length && {
          tags: {
            create: meal.tag_ids.map((tag_id) => ({
              tag: { connect: { id: tag_id } },
            })),
          },
        }),
      },
    });
  }

  async update_meal(meal: UpdateMealInput, meal_id: string, user_id: string) {
    const existing = await db.meal.findUnique({ where: { id: meal_id } });
    if (!existing) throw new AppError("Meal not found", StatusCodes.NOT_FOUND);

    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) throw new AppError("User not found", StatusCodes.NOT_FOUND);

    const isAdmin = user.role === Role.ADMIN;

    if (!isAdmin && existing.created_by !== user_id) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }

    if (!isAdmin && existing.is_public && existing.is_approved) {
      throw new AppError(
        "Cannot edit a public approved meal",
        StatusCodes.FORBIDDEN,
      );
    }

    // Handle ingredient updates inside a transaction to keep contributions in sync
    return await db.$transaction(async (tx) => {
      // Resolve new ingredient contributions if provided
      let ingredientUpdate = {};
      if (meal.ingredients !== undefined) {
        const ingredientIds = meal.ingredients.map((i) => i.ingredient_id);
        const records = await tx.ingredient.findMany({
          where: { id: { in: ingredientIds } },
        });
        const ingredientMap = new Map(records.map((r) => [r.id, r]));

        for (const ing of meal.ingredients) {
          if (!ingredientMap.has(ing.ingredient_id)) {
            throw new AppError(
              `Ingredient ${ing.ingredient_id} not found`,
              StatusCodes.UNPROCESSABLE_ENTITY,
            );
          }
        }

        let calc_protein = 0,
          calc_carb = 0,
          calc_fat = 0;
        for (const ing of meal.ingredients) {
          const record = ingredientMap.get(ing.ingredient_id)!;
          const factor = ing.quantity / 100;
          calc_protein += record.protein_per_100g * factor;
          calc_carb += record.carbs_per_100g * factor;
          calc_fat += record.fat_per_100g * factor;
        }

        ingredientUpdate = {
          // Only use calculated value when user did not explicitly provide the macro
          ...(meal.protein_grams === undefined && {
            protein_grams: calc_protein,
          }),
          ...(meal.carb_grams === undefined && { carb_grams: calc_carb }),
          ...(meal.fat_grams === undefined && { fat_grams: calc_fat }),
          ingredients: {
            // Wipe existing and replace — keeps contribution data consistent
            deleteMany: { meal_id },
            create: meal.ingredients.map((ing) => {
              const record = ingredientMap.get(ing.ingredient_id)!;
              const factor = ing.quantity / 100;
              return {
                quantity: ing.quantity,
                unit: ing.unit,
                calories_contribution: record.calories_per_100g * factor,
                protein_contribution: record.protein_per_100g * factor,
                carb_contribution: record.carbs_per_100g * factor,
                fat_contribution: record.fat_per_100g * factor,
                ingredient: { connect: { id: ing.ingredient_id } },
              };
            }),
          },
        };
      }

      // Handle tag updates if provided
      let tagUpdate = {};
      if (meal.tag_ids !== undefined) {
        tagUpdate = {
          tags: {
            deleteMany: { meal_id },
            create: meal.tag_ids.map((tag_id) => ({
              tag: { connect: { id: tag_id } },
            })),
          },
        };
      }

      const updated_meal = await tx.meal.update({
        where: { id: meal_id },
        data: {
          ...(meal.name !== undefined && { name: meal.name }),
          ...(meal.description !== undefined && {
            description: meal.description,
          }),
          ...(meal.type !== undefined && { type: meal.type }),
          ...(meal.protein_grams !== undefined && {
            protein_grams: meal.protein_grams,
          }),
          ...(meal.carb_grams !== undefined && { carb_grams: meal.carb_grams }),
          ...(meal.fat_grams !== undefined && { fat_grams: meal.fat_grams }),
          ...(meal.serving_size !== undefined && {
            serving_size: meal.serving_size,
          }),
          ...(meal.serving_unit !== undefined && {
            serving_unit: meal.serving_unit,
          }),
          ...(meal.estimated_time_to_prepare_min !== undefined && {
            estimated_time_to_prepare_min: meal.estimated_time_to_prepare_min,
          }),
          ...(meal.recipe_instructions !== undefined && {
            recipe_instructions: meal.recipe_instructions,
          }),
          // Only admins can flip is_public; non-admins sending it are ignored
          ...(meal.is_public !== undefined &&
            isAdmin && { is_public: meal.is_public }),
          // Clear rejection flag when creator edits a rejected meal so they can re-request
          ...(!isAdmin && existing.is_public_rejected && {
            is_public_rejected: false,
          }),
          ...ingredientUpdate,
          ...tagUpdate,
        },
      });
      return await transformMeal(updated_meal);
    });
  }

  async approve_meal(
    meal_id: string,
    is_public: boolean,
    is_approved: boolean,
  ) {
    const meal = await db.meal.findUnique({ where: { id: meal_id } });

    if (!meal) {
      throw new AppError(
        `meal: ${meal_id}, is not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    return await db.meal.update({
      where: { id: meal_id },
      data: is_public
        ? {
            is_public: true,
            is_approved,
            is_public_requested: false,
            is_public_rejected: false,
          }
        : {
            is_public: false,
            is_approved: false,
            is_public_requested: false,
            is_public_rejected: true,
          },
      select: {
        id: true,
        name: true,
        is_approved: true,
        is_public: true,
        is_public_requested: true,
        is_public_rejected: true,
        updated_at: true,
      },
    });
  }

  async delete_meal(user_id: string, meal_id: string) {
    const [user, meal] = await Promise.all([
      db.user.findUnique({ where: { id: user_id } }),
      db.meal.findUnique({ where: { id: meal_id } }),
    ]);

    if (!user) throw new AppError("User not found", StatusCodes.NOT_FOUND);
    if (!meal) throw new AppError("Meal not found", StatusCodes.NOT_FOUND);

    const isAdmin = user.role === Role.ADMIN;

    if (!isAdmin && meal.created_by !== user.id) {
      throw new AppError("Unauthorized", StatusCodes.UNAUTHORIZED);
    }

    if (!isAdmin && meal.is_public && meal.is_approved) {
      throw new AppError(
        "Cannot delete a public approved meal",
        StatusCodes.FORBIDDEN,
      );
    }
    if (meal.image_key) {
      await deleteFromStorage(meal.image_key, MEAL_BUCKET);
    }
    await db.meal.delete({ where: { id: meal_id } });
    return;
  }

  async get_users_fav_meals(user_id: string) {
    const user = await db.user.findUnique({
      where: { id: user_id },
    });
    if (!user) {
      throw new AppError(`No user with id:${user_id}`, StatusCodes.BAD_REQUEST);
    }
    const favorites = await db.favoriteMeal.findMany({
      where: {
        user_id: user_id,
      },
      select: {
        meal_id: true,
        created_at: true,
      },
    });
    return favorites;
  }

  async favorite(user_id: string, meal_id: string) {
    const fav = await db.favoriteMeal.create({
      data: {
        user_id: user_id,
        meal_id: meal_id,
      },
    });
    return fav;
  }

  async unfavorite(user_id: string, meal_id: string) {
    await db.favoriteMeal.delete({
      where: {
        user_id_meal_id: {
          user_id: user_id,
          meal_id: meal_id,
        },
      },
    });
  }

  async get_notes(user_id: string, meal_id: string) {
    const notes = await db.mealNote.findUnique({
      where: {
        user_id_meal_id: {
          user_id: user_id,
          meal_id: meal_id,
        },
      },
    });
    return notes;
  }

  async create_note(user_id: string, meal_id: string, note: string) {
    const created_note = await db.mealNote.upsert({
      where: { user_id_meal_id: { user_id: user_id, meal_id: meal_id } },
      create: { meal_id: meal_id, user_id: user_id, note: note },
      update: { note: note },
    });

    return created_note;
  }

  async get_users_history_meals(
    user_id: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const skip = (page - 1) * limit;

    const [entries, total] = await Promise.all([
      db.dailyLogMeal.findMany({
        where: { daily_log: { user_id } },
        include: {
          meal: true,
          daily_log: { select: { date: true } },
        },
        orderBy: { daily_log: { date: "desc" } },
        skip,
        take: limit,
      }),
      db.dailyLogMeal.count({ where: { daily_log: { user_id } } }),
    ]);

    const history = await Promise.all(
      entries.map(async ({ meal, ...rest }) => ({
        ...rest,
        meal: meal ? await transformMeal(meal) : null,
      })),
    );

    return {
      history,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async delete_notes(user_id: string, meal_id: string) {
    await db.mealNote.delete({
      where: {
        user_id_meal_id: {
          user_id: user_id,
          meal_id: meal_id,
        },
      },
    });
    return;
  }

  async get_tag(tag_id: string) {
    const tag = await db.tag.findUnique({
      where: { id: tag_id },
    });

    if (!tag) {
      throw new AppError(`tag ${tag_id} was not found`, StatusCodes.NOT_FOUND);
    }

    return tag;
  }

  async get_tags(page: number = 1, limit: number = 10, search?: string) {
    const where: Prisma.TagWhereInput = {
      name: { contains: search, mode: "insensitive" },
    };
    const skip = (page - 1) * limit;

    const [tags, total] = await Promise.all([
      db.tag.findMany({
        where,
        take: limit,
        skip,
      }),

      db.tag.count({
        where,
      }),
    ]);

    return {
      tags,
      meta: {
        total: total,
        page: page,
        limit: limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async create_tag(tag: CreateTagInput) {
    return await db.tag.create({
      data: {
        name: tag.name,
        description: tag.description,
      },
    });
  }

  async update_tag(tag_id: string, update: UpdateTagInput) {
    return await db.tag.update({
      where: { id: tag_id },
      data: update,
    });
  }

  async delete_tag(tag_id: string) {
    return await db.tag.delete({
      where: {
        id: tag_id,
      },
    });
  }

  async upload_meal_image(meal_id: string, user_id: string, file: any) {
    const meal = await db.meal.findUnique({
      where: {
        id: meal_id,
      },
    });

    if (!meal) {
      throw new AppError(`meal ${meal_id} not found`, StatusCodes.NOT_FOUND);
    }

    if (meal.image_key != null && meal.image_key != undefined) {
      await deleteFromStorage(meal.image_key, MEAL_BUCKET);
    }
    const key = await uploadToStorage(
      user_id,
      file!.buffer,
      file!.mimetype,
      MEAL_BUCKET,
    );

    if (!key) {
      throw new AppError("could not upload image", StatusCodes.BAD_GATEWAY);
    }

    const updated_meal = await db.meal.update({
      where: { id: meal_id },
      data: {
        image_key: key,
      },
    });

    const url = await getPresignedUrl(key, MEAL_BUCKET);
    return {
      ...updated_meal,
      image_url: url,
    };
  }

  async delete_meal_image(meal_id: string) {
    const meal = await db.meal.findUnique({
      where: {
        id: meal_id,
      },
    });
    if (!meal) {
      throw new AppError(`meal: ${meal_id} not found`, StatusCodes.NOT_FOUND);
    }

    if (meal.image_key != null && meal.image_key != undefined) {
      await deleteFromStorage(meal.image_key, MEAL_BUCKET);
    }

    const updated_meal = await db.meal.update({
      where: {
        id: meal_id,
      },
      data: {
        image_key: null,
      },
    });
    return updated_meal;
  }
}
