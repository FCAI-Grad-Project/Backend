import type { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import type {
  CreateIngredientInput,
  UpdateIngredientInput,
} from "../../models/DTOs/ingredient.types";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";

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
    return {
      ingredients: ingredients,
      meta: {
        total,
        page: Number(page),
        limit: Number(limit),
        total_pages: Math.ceil(total / Number(limit)),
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

    return await db.ingredient.update({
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
  }

  async delete_ingredient(id: string) {
    const res = await db.ingredient.delete({
      where: { id: id },
    });

    return res;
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

  async create_alt_ingredient() {}
  async delete_ingredient_alt(ing_id: string, alt_ing_id: string) {}
}
