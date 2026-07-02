import type {
  PrismaClient,
  Prisma,
  BodyMeasurement,
  UserProfile,
} from "@prisma/client";
import type { ILogRepository, DateRangeFilter } from "../interfaces/ILogRepository";

const LOG_SELECTS = {
  meals: {
    select: {
      id: true,
      meal_id: true,
      meal_type: true,
      portion_multiplier: true,
      image_key: true,
      created_at: true,
      meal: {
        select: {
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
    select: {
      id: true,
      ingredient_id: true,
      type: true,
      quantity: true,
      unit: true,
      image_key: true,
      created_at: true,
      ingredient: {
        select: {
          name: true,
          image_key: true,
          emoji: true,
          calories_per_100g: true,
          protein_per_100g: true,
          carbs_per_100g: true,
          fat_per_100g: true,
        },
      },
    },
  },
  images: {
    select: {
      id: true,
      image_key: true,
      ai_meal_info: true,
      nutrition_info: true,
      matched_meal_id: true,
      created_at: true,
    },
  },
  body_measurement: {
    select: {
      id: true,
      recorded_at: true,
      weight_kg: true,
      height_cm: true,
      waist_cm: true,
      bmi: true,
      rfm: true,
      lbm_kg: true,
      bmr: true,
      tdee: true,
      ibw_kg: true,
    },
  },
};

type MacroDelta = {
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
};

export class PrismaLogRepository implements ILogRepository {
  constructor(private db: PrismaClient) {}

  private buildDateWhere(filter: DateRangeFilter): Prisma.DateTimeFilter | undefined {
    if (!filter.start && !filter.end) return undefined;
    return {
      ...(filter.start && { gte: filter.start }),
      ...(filter.end && { lte: filter.end }),
    };
  }

  findLogs(user_id: string, filter: DateRangeFilter, skip: number, take: number) {
    const dateFilter = this.buildDateWhere(filter);
    return this.db.dailyLog.findMany({
      where: { user_id, ...(dateFilter && { date: dateFilter }) },
      orderBy: { date: "desc" },
      skip,
      take,
      include: LOG_SELECTS,
    });
  }

  countLogs(user_id: string, filter: DateRangeFilter): Promise<number> {
    const dateFilter = this.buildDateWhere(filter);
    return this.db.dailyLog.count({
      where: { user_id, ...(dateFilter && { date: dateFilter }) },
    });
  }

  findLog(user_id: string, date: Date) {
    return this.db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date } },
      include: LOG_SELECTS,
    });
  }

  // --- Meal log entries ----------------------------------------------------

  findMealById(id: string) {
    return this.db.meal.findUnique({
      where: { id },
      select: {
        id: true,
        protein_grams: true,
        carb_grams: true,
        fat_grams: true,
      },
    });
  }

  async addMealToLog(
    user_id: string,
    date: Date,
    entry: { meal_id: string; meal_type: string; portion_multiplier: number },
    delta: MacroDelta,
  ) {
    const [, logEntry] = await this.db.$transaction([
      this.db.dailyLog.upsert({
        where: { user_id_date: { user_id, date } },
        create: { user_id, date, ...delta },
        update: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      this.db.dailyLogMeal.create({
        data: {
          daily_log: { connect: { user_id_date: { user_id, date } } },
          meal: { connect: { id: entry.meal_id } },
          meal_type: entry.meal_type as any,
          portion_multiplier: entry.portion_multiplier,
        },
        select: LOG_SELECTS.meals.select,
      }),
    ]);
    return logEntry;
  }

  findMealLogEntry(id: string) {
    return this.db.dailyLogMeal.findUnique({
      where: { id },
      include: {
        daily_log: { select: { user_id: true } },
        meal: {
          select: { protein_grams: true, carb_grams: true, fat_grams: true },
        },
      },
    });
  }

  async updateMealLogEntry(
    user_id: string,
    date: Date,
    id: string,
    updates: { meal_type?: string; portion_multiplier?: number; image_key?: string | null },
    delta: MacroDelta,
  ) {
    const [, updated] = await this.db.$transaction([
      this.db.dailyLog.update({
        where: { user_id_date: { user_id, date } },
        data: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      this.db.dailyLogMeal.update({
        where: { id },
        data: {
          ...(updates.meal_type && { meal_type: updates.meal_type as any }),
          ...(updates.portion_multiplier && {
            portion_multiplier: updates.portion_multiplier,
          }),
          ...(updates.image_key !== undefined && { image_key: updates.image_key }),
        },
        select: LOG_SELECTS.meals.select,
      }),
    ]);
    return updated;
  }

  async deleteMealLogEntry(
    user_id: string,
    date: Date,
    id: string,
    delta: MacroDelta,
  ) {
    await this.db.$transaction([
      this.db.dailyLog.update({
        where: { user_id_date: { user_id, date } },
        data: {
          total_calories: { decrement: delta.total_calories },
          total_protein: { decrement: delta.total_protein },
          total_carbs: { decrement: delta.total_carbs },
          total_fat: { decrement: delta.total_fat },
        },
      }),
      this.db.dailyLogMeal.delete({ where: { id } }),
    ]);
  }

  // --- Ingredient log entries ----------------------------------------------

  findIngredientById(id: string) {
    return this.db.ingredient.findUnique({
      where: { id },
      select: {
        id: true,
        calories_per_100g: true,
        protein_per_100g: true,
        carbs_per_100g: true,
        fat_per_100g: true,
        portions: { select: { id: true, unit: true, gram_weight: true } },
      },
    });
  }

  async addIngredientToLog(
    user_id: string,
    date: Date,
    entry: {
      ingredient_id: string;
      type: string;
      quantity: number;
      unit: string;
    },
    delta: MacroDelta,
  ) {
    const [, logEntry] = await this.db.$transaction([
      this.db.dailyLog.upsert({
        where: { user_id_date: { user_id, date } },
        create: { user_id, date, ...delta },
        update: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      this.db.dailyLogIngredient.create({
        data: {
          daily_log: { connect: { user_id_date: { user_id, date } } },
          type: entry.type as any,
          ingredient: { connect: { id: entry.ingredient_id } },
          quantity: entry.quantity,
          unit: entry.unit as any,
        },
        select: LOG_SELECTS.ingredients.select,
      }),
    ]);
    return logEntry;
  }

  findIngredientLogEntry(id: string) {
    return this.db.dailyLogIngredient.findUnique({
      where: { id },
      include: {
        daily_log: { select: { user_id: true } },
        ingredient: {
          select: {
            calories_per_100g: true,
            protein_per_100g: true,
            carbs_per_100g: true,
            fat_per_100g: true,
            portions: { select: { id: true, unit: true, gram_weight: true } },
          },
        },
      },
    });
  }

  async updateIngredientLogEntry(
    user_id: string,
    date: Date,
    id: string,
    updates: { quantity?: number; unit?: string; type?: string; image_key?: string | null },
    delta: MacroDelta,
  ) {
    const [, updated] = await this.db.$transaction([
      this.db.dailyLog.update({
        where: { user_id_date: { user_id, date } },
        data: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      this.db.dailyLogIngredient.update({
        where: { id },
        data: {
          ...(updates.quantity !== undefined && { quantity: updates.quantity }),
          ...(updates.unit !== undefined && { unit: updates.unit as any }),
          ...(updates.type !== undefined && { type: updates.type as any }),
          ...(updates.image_key !== undefined && { image_key: updates.image_key }),
        },
        select: LOG_SELECTS.ingredients.select,
      }),
    ]);
    return updated;
  }

  async deleteIngredientLogEntry(
    user_id: string,
    date: Date,
    id: string,
    delta: MacroDelta,
  ) {
    await this.db.$transaction([
      this.db.dailyLog.update({
        where: { user_id_date: { user_id, date } },
        data: {
          total_calories: { decrement: delta.total_calories },
          total_protein: { decrement: delta.total_protein },
          total_carbs: { decrement: delta.total_carbs },
          total_fat: { decrement: delta.total_fat },
        },
      }),
      this.db.dailyLogIngredient.delete({ where: { id } }),
    ]);
  }

  // --- Water --------------------------------------------------------------

  upsertWater(user_id: string, date: Date, cup_size_ml: number) {
    return this.db.dailyLog.upsert({
      where: { user_id_date: { user_id, date } },
      create: { user_id, date, water_ml: cup_size_ml },
      update: { water_ml: { increment: cup_size_ml } },
      select: { water_ml: true },
    });
  }

  getWater(user_id: string, date: Date) {
    return this.db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date } },
      select: { water_ml: true },
    });
  }

  updateWater(user_id: string, date: Date, new_value: number) {
    return this.db.dailyLog.update({
      where: { user_id_date: { user_id, date } },
      data: { water_ml: new_value },
      select: { water_ml: true },
    });
  }

  // --- Body measurements ---------------------------------------------------

  getUserProfile(user_id: string): Promise<UserProfile | null> {
    return this.db.userProfile.findUnique({ where: { user_id } });
  }

  findLatestMeasurement(user_id: string) {
    return this.db.bodyMeasurement.findFirst({
      where: { user_id },
      orderBy: { recorded_at: "desc" },
      select: { id: true, recorded_at: true },
    });
  }

  findMeasurementById(id: string): Promise<BodyMeasurement | null> {
    return this.db.bodyMeasurement.findUnique({ where: { id } });
  }

  findMeasurements(user_id: string, filter: DateRangeFilter, skip: number, take: number) {
    const dateFilter = this.buildDateWhere(filter);
    return this.db.bodyMeasurement.findMany({
      where: { user_id, ...(dateFilter && { recorded_at: dateFilter }) },
      select: { weight_kg: true, height_cm: true, waist_cm: true },
      orderBy: { recorded_at: "desc" },
      skip,
      take,
    });
  }

  countMeasurements(user_id: string, filter: DateRangeFilter): Promise<number> {
    const dateFilter = this.buildDateWhere(filter);
    return this.db.bodyMeasurement.count({
      where: { user_id, ...(dateFilter && { recorded_at: dateFilter }) },
    });
  }

  async upsertMeasurement(
    user_id: string,
    recorded_at: Date,
    date: Date,
    data: {
      weight_kg: number;
      height_cm?: number;
      waist_cm?: number;
      derived: Record<string, number | null>;
      is_most_recent: boolean;
    },
  ): Promise<BodyMeasurement> {
    return this.db.$transaction(async (tx) => {
      const measurement = await tx.bodyMeasurement.upsert({
        where: { user_id_recorded_at: { user_id, recorded_at } },
        update: {
          weight_kg: data.weight_kg,
          height_cm: data.height_cm ?? 0,
          waist_cm: data.waist_cm,
          ...data.derived,
        },
        create: {
          user_id,
          recorded_at,
          weight_kg: data.weight_kg,
          height_cm: data.height_cm ?? 0,
          waist_cm: data.waist_cm,
          ...data.derived,
        },
      });

      await tx.dailyLog.upsert({
        where: { user_id_date: { user_id, date } },
        update: { measurement_id: measurement.id },
        create: { user_id, date, measurement_id: measurement.id },
      });

      if (data.is_most_recent) {
        await tx.userProfile.update({
          where: { user_id },
          data: {
            weight: data.weight_kg,
            height: data.height_cm,
            waist_cm: data.waist_cm,
          },
        });
      }

      return measurement;
    });
  }

  async updateMeasurement(
    id: string,
    data: {
      weight_kg: number;
      height_cm: number | null;
      waist_cm?: number;
      derived: Record<string, number | null>;
      is_most_recent: boolean;
      user_id: string;
    },
  ): Promise<BodyMeasurement> {
    return this.db.$transaction(async (tx) => {
      const measurement = await tx.bodyMeasurement.update({
        where: { id },
        data: {
          weight_kg: data.weight_kg,
          height_cm: data.height_cm ?? undefined,
          waist_cm: data.waist_cm,
          ...data.derived,
        },
      });

      if (data.is_most_recent) {
        await tx.userProfile.update({
          where: { user_id: data.user_id },
          data: {
            weight: data.weight_kg,
            height: data.height_cm ?? undefined,
            waist_cm: data.waist_cm,
          },
        });
      }

      return measurement;
    });
  }

  async deleteMeasurement(
    user_id: string,
    id: string,
    rollback_to?: BodyMeasurement | null,
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.dailyLog.updateMany({
        where: { user_id, measurement_id: id },
        data: { measurement_id: null },
      });

      await tx.bodyMeasurement.delete({ where: { id } });

      if (rollback_to) {
        await tx.userProfile.update({
          where: { user_id },
          data: {
            weight: rollback_to.weight_kg,
            height: rollback_to.height_cm,
            waist_cm: rollback_to.waist_cm ?? undefined,
          },
        });
      }
    });
  }

  findLatestMeasurementExcluding(
    user_id: string,
    exclude_id: string,
  ): Promise<BodyMeasurement | null> {
    return this.db.bodyMeasurement.findFirst({
      where: { user_id, NOT: { id: exclude_id } },
      orderBy: { recorded_at: "desc" },
    });
  }

  async setCoverImage(user_id: string, date: Date, meal_type: string, image_key: string | null) {
    const field = `${meal_type.toLowerCase()}_image_key` as
      | "breakfast_image_key"
      | "lunch_image_key"
      | "dinner_image_key"
      | "snack_image_key";

    await this.db.dailyLog.upsert({
      where: { user_id_date: { user_id, date } },
      create: { user_id, date, [field]: image_key },
      update: { [field]: image_key },
    });
  }
}
