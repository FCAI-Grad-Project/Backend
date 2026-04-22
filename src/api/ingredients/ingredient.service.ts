import type { Prisma } from "@prisma/client";
import { db } from "../../lib/db";

export class IngredientService {
  async get_ingredient(id: string) {
    return await db.ingredient.findUnique({
      where: { id: id },
    });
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
}
