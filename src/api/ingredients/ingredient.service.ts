import type { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import type {
  CreateIngredientInput,
  UpdateIngredientInput,
} from "../../models/DTOs/ingredient.types";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import {
  addImageURL,
  deleteFromStorage,
  MEAL_BUCKET,
  uploadToStorage,
} from "../../lib/s3";
import logger from "../../utils/logger";

export class IngredientService {
  async get_ingredient(id: string) {
    const ingredient = await db.ingredient.findUnique({
      where: { id: id },
      include: { type: true },
    });

    if (!ingredient) {
      throw new AppError(
        `ingredient with id: ${id} were not found`,
        StatusCodes.NOT_FOUND,
      );
    }
    return addImageURL(ingredient, MEAL_BUCKET);
  }

  async get_ingredient_by_barcode(barcode: string) {
    const ingredient = await db.ingredient.findUnique({
      where: { barcode },
      include: { type: true },
    });

    if (!ingredient) {
      throw new AppError(
        `no product found for barcode: ${barcode}`,
        StatusCodes.NOT_FOUND,
      );
    }
    return addImageURL(ingredient, MEAL_BUCKET);
  }

  async get_ingredients(
    page: number = 1,
    limit: number = 10,
    search?: string,
    type?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.IngredientWhereInput = {
      ...(search && {
        name: { contains: search, mode: "insensitive" },
      }),
      ...(type && {
        type: {
          name: { contains: type, mode: "insensitive" },
        },
      }),
    };
    const [ingredients, total] = await Promise.all([
      db.ingredient.findMany({
        where,
        skip,
        take: Number(limit),
        include: {
          type: { select: { name: true, description: true } },
        },
      }),
      db.ingredient.count({ where }),
    ]);
    const ingredients_with_image = await Promise.all(
      ingredients.map((ingredient) => addImageURL(ingredient, MEAL_BUCKET)),
    );
    return {
      ingredients: ingredients_with_image,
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

  async create_ingredient(data: CreateIngredientInput, creator: string) {
    const { alternative_ids, ...ingredientData } = data;
    return await db.ingredient.create({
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
        alternatives: { include: { alt_ingredient: true } },
      },
    });
  }

  async update_ingredient(id: string, data: UpdateIngredientInput) {
    const { alternative_ids, ...ingredientData } = data;

    const ingredient = await db.ingredient.update({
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
        alternatives: { include: { alt_ingredient: true } },
      },
    });

    return addImageURL(ingredient, MEAL_BUCKET);
  }

  async delete_ingredient(id: string) {
    const ingredient = await db.ingredient.delete({
      where: { id: id },
    });
    if (ingredient.image_key) {
      await deleteFromStorage(ingredient.image_key, MEAL_BUCKET);
    }
    return ingredient;
  }

  async get_ingredient_alts(id: string) {
    const res = await db.ingredientAlternative.findMany({
      where: {
        ingredient_id: id,
      },
      select: {
        alt_ingredient: true,
      },
    });

    return res;
  }

  async create_alt_ingredient(id: string, alternative_ids: string[]) {
    const found = await db.ingredient.findMany({
      where: { id: { in: alternative_ids } },
      select: { id: true },
    });

    if (found.length !== alternative_ids.length) {
      throw new AppError(
        "One or more ingredient IDs not found",
        StatusCodes.NOT_FOUND,
      );
    }
    if (alternative_ids.includes(id)) {
      throw new AppError(
        "An ingredient cannot be its own alternative",
        StatusCodes.BAD_REQUEST,
      );
    }
    const pairs = alternative_ids.flatMap((alt_id) => [
      { ingredient_id: id, alt_ingredient_id: alt_id },
      { ingredient_id: alt_id, alt_ingredient_id: id },
    ]);

    return await db.$transaction(
      pairs.map((pair) =>
        db.ingredientAlternative.upsert({
          where: {
            ingredient_id_alt_ingredient_id: pair, // composite @@id
          },
          create: pair,
          update: {}, // already exists, do nothing
        }),
      ),
    );
  }

  async delete_ingredient_alt(id: string, alt_id: string) {
    return await db.$transaction([
      db.ingredientAlternative.deleteMany({
        where: { ingredient_id: id, alt_ingredient_id: alt_id },
      }),
      db.ingredientAlternative.deleteMany({
        where: { ingredient_id: alt_id, alt_ingredient_id: id },
      }),
    ]);
  }

  async upload_ing_image(ing_id: string, user_id: string, file: any) {
    const ingredient = await db.ingredient.findUnique({
      where: {
        id: ing_id,
      },
    });
    if (!ingredient) {
      throw new AppError(
        `ingredient id: ${ing_id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }
    if (ingredient.image_key != null && ingredient.image_key != undefined) {
      await deleteFromStorage(ingredient.image_key, MEAL_BUCKET);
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

    const update_ingredient = await db.ingredient.update({
      where: { id: ing_id },
      data: {
        image_key: key,
      },
    });

    return addImageURL(update_ingredient, MEAL_BUCKET);
  }

  async delete_ing_image(ing_id: string) {
    const ingredient = await db.ingredient.findUnique({
      where: {
        id: ing_id,
      },
    });
    if (!ingredient) {
      throw new AppError(
        `ingredient id: ${ing_id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    if (ingredient.image_key != null && ingredient.image_key != undefined) {
      await deleteFromStorage(ingredient.image_key, MEAL_BUCKET);
    }

    const update_ingredient = await db.ingredient.update({
      where: {
        id: ing_id,
      },
      data: {
        image_key: null,
      },
    });
    return update_ingredient;
  }

  async get_users_fav_ingredients(user_id: string) {
    const ingredients = await db.favoriteIngredient.findMany({
      where: {
        user_id: user_id,
      },
      select: {
        ingredient_id: true,
      },
    });
    return ingredients;
  }

  async favorite(user_id: string, ingredient_id: string) {
    const ingredient = await db.ingredient.findUnique({
      where: {
        id: ingredient_id,
      },
    });

    if (!ingredient) {
      throw new AppError(
        `ingredient id: ${ingredient_id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    await db.favoriteIngredient.upsert({
      where: {
        user_id_ingredient_id: {
          user_id: user_id,
          ingredient_id: ingredient_id,
        },
      },
      create: {
        user_id: user_id,
        ingredient_id: ingredient_id,
      },
      update: {},
    });

    return;
  }

  async unfavorite(user_id: string, ingredient_id: string) {
    const ingredient = await db.ingredient.findUnique({
      where: {
        id: ingredient_id,
      },
    });

    if (!ingredient) {
      throw new AppError(
        `ingredient id: ${ingredient_id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    await db.favoriteIngredient.delete({
      where: {
        user_id_ingredient_id: {
          user_id: user_id,
          ingredient_id: ingredient_id,
        },
      },
    });
    return;
  }

  async get_users_history(
    user_id: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const skip = (page - 1) * limit;

    const [entries, total] = await Promise.all([
      db.dailyLogIngredient.findMany({
        where: { daily_log: { user_id } },
        include: {
          ingredient: { include: { type: true } },
          daily_log: { select: { date: true } },
        },
        orderBy: { daily_log: { date: "desc" } },
        skip,
        take: limit,
      }),
      db.dailyLogIngredient.count({ where: { daily_log: { user_id } } }),
    ]);

    const history = await Promise.all(
      entries.map(async ({ ingredient, ...rest }) => ({
        ...rest,
        ingredient: ingredient ? await addImageURL(ingredient, MEAL_BUCKET) : null,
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
}
