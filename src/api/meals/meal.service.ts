import type { MealType, Prisma, PrismaClient } from "@prisma/client";
import { db } from "../../lib/db";

export class MealService {
  async get_meal_by_id(meal_id: string) {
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

    return meal;
  }

  async get_meals(
    page: number = 1,
    limit: number = 10,
    search?: string,
    type?: string,
    tag?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealWhereInput = {
      is_public: true,
      is_approved: true,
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
          _count: { select: { favorites: true, mealRatings: true } },
        },
      }),
      db.meal.count({ where }),
    ]);

    return {
      meals: meals,
      meta: {
        total,
        page: Number(page),
        limit: Number(limit),
        total_pages: Math.ceil(total / Number(limit)),
      },
    };
  }

  // async create_meal() {}

  // async get_users_fav_meals(user_id: string) {
  //   return null;
  // }
  //
  // async favorite(user_id: string, meal_id: string) {
  //   return null;
  // }
  //
  // async unfavorite(user_id: string, meal_id: string) {
  //   return null;
  // }
}
