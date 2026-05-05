import { StatusCodes } from "http-status-codes";
import { AppError } from "../../errors/app.error";
import { db } from "../../lib/db";
import logger from "../../utils/logger";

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

  async get_log(user_id: string, date: string) {
    logger.debug(`user_id: ${user_id}\ndate: ${date}`);
    const log = await db.dailyLog.findUnique({
      where: {
        user_id_date: {
          user_id: user_id,
          date: new Date(date),
        },
      },
      include: {
        meals: {
          include: {
            meal: {
              select: {
                id: true,
                name: true,
                image_key: true,
                type: true,
                protein_grams: true,
                carb_grams: true,
                fat_grams: true,
                serving_size: true,
                serving_unit: true,
                estimated_time_to_prepare_min: true,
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
                fiber_per_100g: true,
              },
            },
          },
        },
        images: true,
        body_measurement: {
          select: {
            weight_kg: true,
            bmi: true,
            tdee: true,
          },
        },
      },
    });
    if (!log) {
      throw new AppError(
        `no log for user ${user_id} with date ${date}`,
        StatusCodes.NOT_FOUND,
      );
    }
    return log;
  }
}
