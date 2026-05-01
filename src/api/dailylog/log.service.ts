import { db } from "../../lib/db";

export class LogService {
  async get_log_from_to(
    user_id: string,
    page: number,
    limit: number,
    start_date: string | undefined,
    end_date: string | undefined,
  ) {
    const where = {
      user_id,
      date: {
        ...(start_date && { gte: new Date(start_date) }),
        ...(end_date && { lte: new Date(end_date) }),
      },
    };
    const [logs, total] = await Promise.all([
      db.dailyLog.findMany({
        where,
        orderBy: { date: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          meals: {
            include: {
              meal: {
                select: {
                  id: true,
                  name: true,
                  image_key: true,
                  protein_grams: true,
                  carb_grams: true,
                  fat_grams: true,
                  serving_size: true,
                  serving_unit: true,
                },
              },
            },
          },
          ingredients: {
            include: {
              ingredient: {
                select: {
                  id: true,
                  name: true,
                  protein_per_100g: true,
                  carbs_per_100g: true,
                  fat_per_100g: true,
                  calories_per_100g: true,
                },
              },
            },
          },
          images: true,
        },
      }),
      db.dailyLog.count({ where }),
    ]);

    return {
      data: logs,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }
}
