import { StatusCodes } from "http-status-codes";
import { AppError, NotFoundError } from "../../errors/app.error";
import { db } from "../../lib/db";
import logger from "../../utils/logger";
import type {
  AddBodyMeasurementsType,
  AddIngredientEntryBodyType,
  AddMealEntryBodyType,
  UpdateBodyMeasurementsType,
  UpdateIngredientEntryBodyType,
  UpdateMealEntryBodyType,
} from "../../models/DTOs/log.types";
import {
  calcCaloriesFromMacros,
  computeBodyMeasurements,
  deriveAge,
} from "../../utils/equations";
import type { Prisma } from "@prisma/client";

const LOG_SELECTS = {
  meals: {
    select: {
      id: true,
      meal_id: true,
      meal_type: true,
      portion_multiplier: true,
      created_at: true,
    },
  },
  ingredients: {
    select: {
      id: true,
      ingredient_id: true,
      quantity: true,
      unit: true,
      created_at: true,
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
        include: LOG_SELECTS,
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
        has_next: page * limit < total,
        has_prev: page > 1,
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
      include: LOG_SELECTS,
    });
    if (!log) {
      throw new NotFoundError(`no log for user ${user_id} with date ${date}`);
    }
    return log;
  }

  async add_meal_to_log(
    user_id: string,
    date: string,
    meal_entry: AddMealEntryBodyType,
  ) {
    // Verify meal exists before touching the log
    const meal = await db.meal.findUnique({
      where: { id: meal_entry.meal_id },
      select: {
        id: true,
        protein_grams: true,
        carb_grams: true,
        fat_grams: true,
      },
    });

    if (!meal) {
      throw new NotFoundError("Meal not found");
    }

    const p = meal_entry.portion_multiplier;
    const delta = {
      total_calories:
        calcCaloriesFromMacros({
          protein_grams: meal.protein_grams,
          carb_grams: meal.carb_grams,
          fat_grams: meal.fat_grams,
        }) * p,
      total_protein: meal.protein_grams * p,
      total_carbs: meal.carb_grams * p,
      total_fat: meal.fat_grams * p,
    };

    // upsert the daily log (create if first entry of the day), then add the meal entry
    const [, entry] = await db.$transaction([
      db.dailyLog.upsert({
        where: { user_id_date: { user_id, date: new Date(date) } },
        create: {
          user_id,
          date: new Date(date),
          total_calories: delta.total_calories,
          total_protein: delta.total_protein,
          total_carbs: delta.total_carbs,
          total_fat: delta.total_fat,
        },
        update: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      db.dailyLogMeal.create({
        data: {
          daily_log: {
            connect: { user_id_date: { user_id, date: new Date(date) } },
          },
          meal: { connect: { id: meal_entry.meal_id } },
          meal_type: meal_entry.meal_type,
          portion_multiplier: p,
        },
        select: LOG_SELECTS.meals.select,
      }),
    ]);

    return entry;
  }

  async edit_meal_log(
    user_id: string,
    date: string,
    meal_log_id: string,
    meal_entry: UpdateMealEntryBodyType,
  ) {
    // Fetch existing entry to compute the macro delta
    const existing = await db.dailyLogMeal.findUnique({
      where: { id: meal_log_id },
      include: {
        daily_log: { select: { user_id: true } },
        meal: {
          select: { protein_grams: true, carb_grams: true, fat_grams: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError("Meal log entry not found");
    }

    if (existing.daily_log.user_id !== user_id) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }

    const old_p = existing.portion_multiplier;
    const new_p = meal_entry.portion_multiplier ?? old_p;
    const { protein_grams, carb_grams, fat_grams } = existing.meal!;

    const old_calories =
      calcCaloriesFromMacros({
        protein_grams: protein_grams,
        carb_grams: carb_grams,
        fat_grams: fat_grams,
      }) * old_p;
    const new_calories =
      calcCaloriesFromMacros({
        protein_grams: protein_grams,
        carb_grams: carb_grams,
        fat_grams: fat_grams,
      }) * new_p;

    const delta = {
      total_calories: new_calories - old_calories,
      total_protein: protein_grams * (new_p - old_p),
      total_carbs: carb_grams * (new_p - old_p),
      total_fat: fat_grams * (new_p - old_p),
    };

    const [, updated] = await db.$transaction([
      db.dailyLog.update({
        where: { user_id_date: { user_id, date: new Date(date) } },
        data: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      db.dailyLogMeal.update({
        where: { id: meal_log_id },
        data: {
          ...(meal_entry.meal_type && { meal_type: meal_entry.meal_type }),
          ...(meal_entry.portion_multiplier && { portion_multiplier: new_p }),
        },
        select: LOG_SELECTS.meals.select,
      }),
    ]);

    return updated;
  }

  async delete_meal_log(user_id: string, date: string, meal_log_id: string) {
    const existing = await db.dailyLogMeal.findUnique({
      where: { id: meal_log_id },
      include: {
        daily_log: { select: { user_id: true } },
        meal: {
          select: { protein_grams: true, carb_grams: true, fat_grams: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError("Meal log entry not found");
    }

    if (existing.daily_log.user_id !== user_id) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }

    const p = existing.portion_multiplier;
    // meal can be null (SetNull on delete) — guard before computing delta
    const delta = existing.meal
      ? {
          total_calories:
            calcCaloriesFromMacros({
              protein_grams: existing.meal.protein_grams,
              carb_grams: existing.meal.carb_grams,
              fat_grams: existing.meal.fat_grams,
            }) * p,
          total_protein: existing.meal.protein_grams * p,
          total_carbs: existing.meal.carb_grams * p,
          total_fat: existing.meal.fat_grams * p,
        }
      : { total_calories: 0, total_protein: 0, total_carbs: 0, total_fat: 0 };

    await db.$transaction([
      db.dailyLog.update({
        where: { user_id_date: { user_id, date: new Date(date) } },
        data: {
          total_calories: { decrement: delta.total_calories },
          total_protein: { decrement: delta.total_protein },
          total_carbs: { decrement: delta.total_carbs },
          total_fat: { decrement: delta.total_fat },
        },
      }),
      db.dailyLogMeal.delete({ where: { id: meal_log_id } }),
    ]);
  }

  async add_ingredient_to_log(
    user_id: string,
    date: string,
    ingredient_entry: AddIngredientEntryBodyType,
  ) {
    const ingredient = await db.ingredient.findUnique({
      where: { id: ingredient_entry.ingredient_id },
      select: {
        id: true,
        calories_per_100g: true,
        protein_per_100g: true,
        carbs_per_100g: true,
        fat_per_100g: true,
        base_unit_weight: true,
      },
    });

    if (!ingredient) {
      throw new NotFoundError("Ingredient not found");
    }

    // Convert quantity to grams for macro calculation
    const grams =
      ingredient_entry.unit === "g"
        ? ingredient_entry.quantity
        : ingredient_entry.quantity * ingredient.base_unit_weight;

    const factor = grams / 100;
    const delta = {
      total_calories: ingredient.calories_per_100g * factor,
      total_protein: ingredient.protein_per_100g * factor,
      total_carbs: ingredient.carbs_per_100g * factor,
      total_fat: ingredient.fat_per_100g * factor,
    };

    const [, entry] = await db.$transaction([
      db.dailyLog.upsert({
        where: { user_id_date: { user_id, date: new Date(date) } },
        create: {
          user_id,
          date: new Date(date),
          ...delta,
        },
        update: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      db.dailyLogIngredient.create({
        data: {
          daily_log: {
            connect: { user_id_date: { user_id, date: new Date(date) } },
          },
          ingredient: { connect: { id: ingredient_entry.ingredient_id } },
          quantity: ingredient_entry.quantity,
          unit: ingredient_entry.unit,
        },
        select: LOG_SELECTS.ingredients.select,
      }),
    ]);

    return entry;
  }

  async edit_ingredient_log(
    user_id: string,
    date: string,
    ingredient_log_id: string,
    ingredient_entry: UpdateIngredientEntryBodyType,
  ) {
    const existing = await db.dailyLogIngredient.findUnique({
      where: { id: ingredient_log_id },
      include: {
        daily_log: { select: { user_id: true } },
        ingredient: {
          select: {
            calories_per_100g: true,
            protein_per_100g: true,
            carbs_per_100g: true,
            fat_per_100g: true,
            base_unit_weight: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError("Ingredient log entry not found");
    }

    if (existing.daily_log.user_id !== user_id) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }

    const ing = existing.ingredient!;
    const old_grams =
      existing.unit === "g"
        ? existing.quantity
        : existing.quantity * ing.base_unit_weight;
    const new_quantity = ingredient_entry.quantity ?? existing.quantity;
    const new_unit = ingredient_entry.unit ?? existing.unit;
    const new_grams =
      new_unit === "g" ? new_quantity : new_quantity * ing.base_unit_weight;

    const delta = {
      total_calories: (ing.calories_per_100g * (new_grams - old_grams)) / 100,
      total_protein: (ing.protein_per_100g * (new_grams - old_grams)) / 100,
      total_carbs: (ing.carbs_per_100g * (new_grams - old_grams)) / 100,
      total_fat: (ing.fat_per_100g * (new_grams - old_grams)) / 100,
    };

    const [, updated] = await db.$transaction([
      db.dailyLog.update({
        where: { user_id_date: { user_id, date: new Date(date) } },
        data: {
          total_calories: { increment: delta.total_calories },
          total_protein: { increment: delta.total_protein },
          total_carbs: { increment: delta.total_carbs },
          total_fat: { increment: delta.total_fat },
        },
      }),
      db.dailyLogIngredient.update({
        where: { id: ingredient_log_id },
        data: {
          ...(ingredient_entry.quantity && { quantity: new_quantity }),
          ...(ingredient_entry.unit && { unit: new_unit }),
        },
        select: LOG_SELECTS.ingredients.select,
      }),
    ]);

    return updated;
  }

  async delete_ingredient_log(
    user_id: string,
    date: string,
    ingredient_log_id: string,
  ) {
    const existing = await db.dailyLogIngredient.findUnique({
      where: { id: ingredient_log_id },
      include: {
        daily_log: { select: { user_id: true } },
        ingredient: {
          select: {
            calories_per_100g: true,
            protein_per_100g: true,
            carbs_per_100g: true,
            fat_per_100g: true,
            base_unit_weight: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError("Ingredient log entry not found");
    }

    if (existing.daily_log.user_id !== user_id) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }

    const ing = existing.ingredient;
    const delta = ing
      ? (() => {
          const grams =
            existing.unit === "g"
              ? existing.quantity
              : existing.quantity * ing.base_unit_weight;
          const factor = grams / 100;
          return {
            total_calories: ing.calories_per_100g * factor,
            total_protein: ing.protein_per_100g * factor,
            total_carbs: ing.carbs_per_100g * factor,
            total_fat: ing.fat_per_100g * factor,
          };
        })()
      : { total_calories: 0, total_protein: 0, total_carbs: 0, total_fat: 0 };

    await db.$transaction([
      db.dailyLog.update({
        where: { user_id_date: { user_id, date: new Date(date) } },
        data: {
          total_calories: { decrement: delta.total_calories },
          total_protein: { decrement: delta.total_protein },
          total_carbs: { decrement: delta.total_carbs },
          total_fat: { decrement: delta.total_fat },
        },
      }),
      db.dailyLogIngredient.delete({ where: { id: ingredient_log_id } }),
    ]);
  }

  async get_measurements_from_to(
    user_id: string,
    page: number,
    limit: number,
    start_date: string | undefined,
    end_date: string | undefined,
  ) {
    const where: Prisma.BodyMeasurementWhereInput = {
      user_id,
      ...(start_date || end_date
        ? {
            recorded_at: {
              ...(start_date ? { gte: new Date(start_date) } : {}),
              ...(end_date ? { lte: new Date(end_date) } : {}),
            },
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      db.bodyMeasurement.findMany({
        where,
        select: { weight_kg: true, height_cm: true, waist_cm: true },
        orderBy: { recorded_at: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.bodyMeasurement.count({ where }),
    ]);

    return {
      data,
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

  async add_body_measurement(
    user_id: string,
    date: string,
    body: AddBodyMeasurementsType,
  ) {
    const recorded_at = body.recorded_at
      ? new Date(body.recorded_at)
      : new Date(date); // use the log date if the client didn't send one

    const profile = await db.userProfile.findUnique({
      where: { user_id },
    });

    if (!profile) {
      throw new NotFoundError(`user ${user_id} has no profile`);
    }

    // Pull the user's current height if not provided in the request
    // (height is optional in the schema — fall back to the profile value)
    let height_cm = body.height_cm;
    if (!height_cm) {
      height_cm = profile.height ?? undefined;
    }

    let waist_cm = body.waist_cm;
    if (!waist_cm) {
      waist_cm = profile.waist_cm ?? undefined;
    }

    // Compute derived fields (see equations.ts in your codebase)
    const derived = computeBodyMeasurements({
      weight_kg: body.weight_kg,
      height_cm: height_cm,
      age_years: deriveAge(profile.date_of_birth),
      gender: profile.gender,
      activity_level: profile.activity_level,
      waist_cm: waist_cm,
    });

    // Upsert the measurement (one per user per date)
    const measurement = await db.bodyMeasurement.upsert({
      where: {
        user_id_recorded_at: { user_id, recorded_at },
      },
      update: {
        weight_kg: body.weight_kg,
        height_cm: height_cm ?? 0,
        waist_cm: body.waist_cm,
        ...derived,
      },
      create: {
        user_id,
        recorded_at,
        weight_kg: body.weight_kg,
        height_cm: height_cm,
        waist_cm: waist_cm,
        ...derived,
      },
    });

    // Link the measurement to today's DailyLog (upsert the log first so it
    // exists even if the user hasn't logged any food yet today)
    await db.dailyLog.upsert({
      where: { user_id_date: { user_id, date: new Date(date) } },
      update: { measurement_id: measurement.id },
      create: {
        user_id,
        date: new Date(date),
        measurement_id: measurement.id,
      },
    });

    // TODO: link or update the profiles data in all of body measurement methods
    return measurement;
  }

  async edit_body_measurement(
    user_id: string,
    entryId: string, // BodyMeasurement.id
    body: UpdateBodyMeasurementsType,
  ) {
    // Verify the measurement belongs to this user
    const existing = await db.bodyMeasurement.findFirst({
      where: { id: entryId, user_id },
    });

    if (!existing) {
      throw new NotFoundError("Body measurement not found");
    }

    const profile = await db.userProfile.findUnique({
      where: { user_id: user_id },
    });

    if (!profile) {
      throw new NotFoundError("Body measurement not found");
    }

    // Recompute derived fields with the merged values
    const weight_kg = body.weight_kg ?? existing.weight_kg;
    const height_cm = body.height_cm ?? existing.height_cm;
    const waist_cm = body.waist_cm ?? existing.waist_cm;

    const derived = computeBodyMeasurements({
      weight_kg: body.weight_kg!,
      height_cm: height_cm,
      age_years: deriveAge(profile.date_of_birth),
      gender: profile.gender,
      activity_level: profile.activity_level,
      waist_cm: waist_cm!,
    });

    return db.bodyMeasurement.update({
      where: { id: entryId },
      data: {
        weight_kg,
        height_cm,
        waist_cm,
        ...derived,
      },
    });
  }

  async delete_body_measurement(user_id: string, entryId: string) {
    // Verify ownership
    const existing = await db.bodyMeasurement.findFirst({
      where: { id: entryId, user_id },
    });

    if (!existing) {
      throw new NotFoundError("Body measurement not found");
    }

    // Unlink from the DailyLog before deleting so the FK reference is cleared
    await db.dailyLog.updateMany({
      where: { user_id, measurement_id: entryId },
      data: { measurement_id: null },
    });

    await db.bodyMeasurement.delete({ where: { id: entryId } });
  }
}
