import { MealPublicRequestStatus, Role, type MealType } from "@prisma/client";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import type {
  CreateMealInput,
  CreateTagInput,
  UpdateMealInput,
  UpdateTagInput,
} from "../../models/DTOs/meal.types";
import { MEAL_BUCKET } from "../../lib/s3";
import type { PrismaMealRepository } from "../../repositories/prisma/PrismaMealRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type { IMealApprovalPublisher } from "../../interfaces/IMealApprovalPublisher";
import { env } from "../../config/env";
import logger from "../../utils/logger";

export class MealService {
  constructor(
    private repo: PrismaMealRepository,
    private storage: IStorageService,
    private publishMealApproval: IMealApprovalPublisher,
  ) {}

  private async transformMeal(meal: any) {
    const { image_key, ...rest } = meal;
    return {
      ...rest,
      image_url: image_key
        ? await this.storage.getPresignedUrl(image_key, MEAL_BUCKET)
        : null,
    };
  }

  private transformMeals(meals: any[]) {
    return Promise.all(meals.map((m) => this.transformMeal(m)));
  }

  async get_meal_by_id(
    meal_id: string,
    requester_id?: string,
    requester_role?: string,
  ) {
    const meal = await this.repo.findById(meal_id);
    if (!meal) return null;

    const isOwner = requester_id && meal.created_by === requester_id;
    const isAdmin = requester_role === Role.ADMIN;

    if (!meal.visibility?.is_public && !isOwner && !isAdmin) {
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    }

    const { publicRequests, ...mealRest } = meal;
    return this.transformMeal({
      ...mealRest,
      latest_public_request:
        isOwner || isAdmin ? (publicRequests[0] ?? null) : undefined,
    });
  }

  async request_public(meal_id: string, user_id: string) {
    const meal = await this.repo.findById(meal_id);
    if (!meal) throw new AppError("Meal not found", StatusCodes.NOT_FOUND);
    if (meal.created_by !== user_id)
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    if (meal.visibility?.is_public && meal.visibility?.is_approved)
      throw new AppError("Meal is already public", StatusCodes.BAD_REQUEST);

    const active = await this.repo.findActivePublicRequest(meal_id);
    if (active)
      throw new AppError(
        "Public request is already pending",
        StatusCodes.BAD_REQUEST,
      );

    if (env.server.env_type === "production") {
      if (!meal.image_key)
        throw new AppError(
          "Meal must have an image before requesting public status",
          StatusCodes.UNPROCESSABLE_ENTITY,
        );
      if (!meal.tags.length)
        throw new AppError(
          "Meal must have at least one tag before requesting public status",
          StatusCodes.UNPROCESSABLE_ENTITY,
        );
    }

    const status =
      env.server.env_type === "production"
        ? MealPublicRequestStatus.PENDING_AUTO
        : MealPublicRequestStatus.PENDING_ADMIN;

    const [request, mealData] = await Promise.all([
      this.repo.createPublicRequest(meal_id, user_id, status),
      this.repo.getMealForApprovalPublish(meal_id),
    ]);

    if (env.server.env_type === "production" && mealData) {
      const { image_key, ...mealWithoutKey } = mealData as any;
      const image_url = image_key
        ? await this.storage.getPresignedUrl(image_key, MEAL_BUCKET)
        : null;
      this.publishMealApproval({ ...mealWithoutKey, image_url } as Record<
        string,
        unknown
      >).catch((err) =>
        logger.error({ err, meal_id }, "Failed to publish meal for approval"),
      );
    }

    return request;
  }

  async get_meals(
    page = 1,
    limit = 10,
    search?: string,
    type?: string,
    tag?: string,
    user_id?: string,
  ) {
    const skip = (page - 1) * limit;
    const [meals, total] = await Promise.all([
      this.repo.findMany({
        skip,
        take: Number(limit),
        search,
        type,
        tag,
        user_id,
      }),
      this.repo.count({ search, type, tag, user_id }),
    ]);
    return {
      meals: await this.transformMeals(meals),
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
    page = 1,
    limit = 10,
    min_coverage = 0,
    user_id?: string,
  ) {
    const skip = (page - 1) * limit;
    const patterns = ingredients.map((i) => `%${i}%`);
    const ranked = await this.repo.searchByIngredients(
      patterns,
      user_id,
      min_coverage,
    );

    const total = ranked.length;
    const pageIds = ranked.slice(skip, skip + limit).map((r) => r.meal_id);
    const coverageMap = new Map(
      ranked.map((r) => [r.meal_id, r.coverage_ratio]),
    );

    const meals = await this.repo.findManyByIds(pageIds);
    const sorted = pageIds
      .map((id) => meals.find((m) => m.id === id)!)
      .map((meal) => ({ ...meal, coverage_ratio: coverageMap.get(meal.id) }));

    return {
      meals: await this.transformMeals(sorted),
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
    const user = await this.repo.findUserById(user_id);
    if (!user) throw new AppError("User not found", StatusCodes.NOT_FOUND);

    const isAdmin = user.role === "ADMIN";
    const ingredientIds = meal.ingredients?.map((i) => i.ingredient_id) ?? [];
    const ingredientRecords = ingredientIds.length
      ? await this.repo.findIngredientsByIds(ingredientIds)
      : [];
    const ingredientMap = new Map(ingredientRecords.map((i) => [i.id, i]));

    for (const ing of meal.ingredients ?? []) {
      if (!ingredientMap.has(ing.ingredient_id))
        throw new AppError(
          `Ingredient ${ing.ingredient_id} not found`,
          StatusCodes.UNPROCESSABLE_ENTITY,
        );
    }

    let calc_protein = 0,
      calc_carb = 0,
      calc_fat = 0;
    const contributions = (meal.ingredients ?? []).map((ing) => {
      const record = ingredientMap.get(ing.ingredient_id)!;
      const factor = ing.quantity / 100;
      const c = {
        ingredient_id: ing.ingredient_id,
        quantity: ing.quantity,
        unit: ing.unit,
        calories_contribution: record.calories_per_100g * factor,
        protein_contribution: record.protein_per_100g * factor,
        carb_contribution: record.carbs_per_100g * factor,
        fat_contribution: record.fat_per_100g * factor,
      };
      calc_protein += c.protein_contribution;
      calc_carb += c.carb_contribution;
      calc_fat += c.fat_contribution;
      return c;
    });

    return this.repo.create({
      name: meal.name,
      description: meal.description,
      type: meal.type as MealType,
      protein_grams: meal.protein_grams ?? calc_protein,
      carb_grams: meal.carb_grams ?? calc_carb,
      fat_grams: meal.fat_grams ?? calc_fat,
      serving_size: meal.serving_size,
      serving_unit: meal.serving_unit,
      estimated_time_to_prepare_min: meal.estimated_time_to_prepare_min,
      recipe_instructions: meal.recipe_instructions,
      user_id,
      is_public: meal.is_public ?? false,
      is_admin: isAdmin,
      ingredients: contributions,
      tag_ids: meal.tag_ids ?? [],
    });
  }

  async update_meal(meal: UpdateMealInput, meal_id: string, user_id: string) {
    const existing = await this.repo.findById(meal_id);
    if (!existing) throw new AppError("Meal not found", StatusCodes.NOT_FOUND);

    const user = await this.repo.findUserById(user_id);
    if (!user) throw new AppError("User not found", StatusCodes.NOT_FOUND);

    const isAdmin = user.role === Role.ADMIN;
    if (!isAdmin && existing.created_by !== user_id)
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);
    if (
      !isAdmin &&
      existing.visibility?.is_public &&
      existing.visibility?.is_approved
    )
      throw new AppError(
        "Cannot edit a public approved meal",
        StatusCodes.FORBIDDEN,
      );

    let contributions: typeof meal.ingredients extends undefined
      ? undefined
      : any[] | undefined;

    if (meal.ingredients !== undefined) {
      const ingredientIds = meal.ingredients.map((i) => i.ingredient_id);
      const records = await this.repo.findIngredientsByIds(ingredientIds);
      const ingredientMap = new Map(records.map((r) => [r.id, r]));

      for (const ing of meal.ingredients) {
        if (!ingredientMap.has(ing.ingredient_id))
          throw new AppError(
            `Ingredient ${ing.ingredient_id} not found`,
            StatusCodes.UNPROCESSABLE_ENTITY,
          );
      }

      contributions = meal.ingredients.map((ing) => {
        const record = ingredientMap.get(ing.ingredient_id)!;
        const factor = ing.quantity / 100;
        return {
          ingredient_id: ing.ingredient_id,
          quantity: ing.quantity,
          unit: ing.unit,
          calories_contribution: record.calories_per_100g * factor,
          protein_contribution: record.protein_per_100g * factor,
          carb_contribution: record.carbs_per_100g * factor,
          fat_contribution: record.fat_per_100g * factor,
        };
      }) as any;
    }

    const updated = await this.repo.update(meal_id, {
      name: meal.name,
      description: meal.description,
      type: meal.type as MealType | undefined,
      protein_grams: meal.protein_grams,
      carb_grams: meal.carb_grams,
      fat_grams: meal.fat_grams,
      serving_size: meal.serving_size,
      serving_unit: meal.serving_unit,
      estimated_time_to_prepare_min: meal.estimated_time_to_prepare_min,
      recipe_instructions: meal.recipe_instructions,
      is_public: meal.is_public,
      is_admin: isAdmin,
      ingredients: contributions,
      tag_ids: meal.tag_ids,
    });
    return this.transformMeal(updated);
  }

  async approve_meal(
    meal_id: string,
    is_public: boolean,
    is_approved: boolean,
    admin_id: string,
    rejection_reason?: string,
  ) {
    const meal = await this.repo.findById(meal_id);
    if (!meal)
      throw new AppError(
        `meal: ${meal_id}, is not found`,
        StatusCodes.NOT_FOUND,
      );

    const pendingRequest = await this.repo.findActivePublicRequest(meal_id);
    const visibility = await this.repo.approveMeal({
      meal_id,
      is_public,
      is_approved,
      admin_id,
      rejection_reason,
      pending_request_id: pendingRequest?.id,
    });

    return {
      id: meal_id,
      name: meal.name,
      visibility,
      updated_at: visibility.updated_at,
    };
  }

  async delete_meal(user_id: string, meal_id: string) {
    const [user, meal] = await Promise.all([
      this.repo.findUserById(user_id),
      this.repo.findById(meal_id),
    ]);
    if (!user) throw new AppError("User not found", StatusCodes.NOT_FOUND);
    if (!meal) throw new AppError("Meal not found", StatusCodes.NOT_FOUND);

    const isAdmin = user.role === Role.ADMIN;
    if (!isAdmin && meal.created_by !== user.id)
      throw new AppError("Unauthorized", StatusCodes.UNAUTHORIZED);
    if (!isAdmin && meal.visibility?.is_public && meal.visibility?.is_approved)
      throw new AppError(
        "Cannot delete a public approved meal",
        StatusCodes.FORBIDDEN,
      );

    if (meal.image_key) await this.storage.delete(meal.image_key, MEAL_BUCKET);
    await this.repo.delete(meal_id);
  }

  async get_users_fav_meals(user_id: string) {
    const user = await this.repo.findUserById(user_id);
    if (!user)
      throw new AppError(`No user with id:${user_id}`, StatusCodes.BAD_REQUEST);
    return this.repo.getUserFavorites(user_id);
  }

  async favorite(user_id: string, meal_id: string) {
    return this.repo.addFavorite(user_id, meal_id);
  }
  async unfavorite(user_id: string, meal_id: string) {
    await this.repo.removeFavorite(user_id, meal_id);
  }
  async get_notes(user_id: string, meal_id: string) {
    return this.repo.getNote(user_id, meal_id);
  }
  async create_note(user_id: string, meal_id: string, note: string) {
    return this.repo.upsertNote(user_id, meal_id, note);
  }
  async delete_notes(user_id: string, meal_id: string) {
    await this.repo.deleteNote(user_id, meal_id);
  }

  async get_users_history_meals(user_id: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const [entries, total] = await Promise.all([
      this.repo.getUserHistory(user_id, skip, limit),
      this.repo.countUserHistory(user_id),
    ]);
    const history = await Promise.all(
      entries.map(async ({ meal, ...rest }) => ({
        ...rest,
        meal: meal ? await this.transformMeal(meal) : null,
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

  async get_tag(tag_id: string) {
    const tag = await this.repo.findTag(tag_id);
    if (!tag)
      throw new AppError(`tag ${tag_id} was not found`, StatusCodes.NOT_FOUND);
    return tag;
  }

  async get_tags(page = 1, limit = 10, search?: string) {
    const skip = (page - 1) * limit;
    const [tags, total] = await Promise.all([
      this.repo.findTags(skip, limit, search),
      this.repo.countTags(search),
    ]);
    return {
      tags,
      meta: { total, page, limit, total_pages: Math.ceil(total / limit) },
    };
  }

  async create_tag(tag: CreateTagInput) {
    return this.repo.createTag(tag);
  }
  async update_tag(tag_id: string, update: UpdateTagInput) {
    return this.repo.updateTag(tag_id, update);
  }
  async delete_tag(tag_id: string) {
    return this.repo.deleteTag(tag_id);
  }

  async upload_meal_image(meal_id: string, user_id: string, file: any) {
    const meal = await this.repo.findById(meal_id);
    if (!meal)
      throw new AppError(`meal ${meal_id} not found`, StatusCodes.NOT_FOUND);

    if (meal.image_key) await this.storage.delete(meal.image_key, MEAL_BUCKET);

    const key = await this.storage.upload(
      user_id,
      file!.buffer,
      file!.mimetype,
      MEAL_BUCKET,
    );
    if (!key)
      throw new AppError("could not upload image", StatusCodes.BAD_GATEWAY);

    const updated_meal = await this.repo.updateImageKey(meal_id, key);
    const url = await this.storage.getPresignedUrl(key, MEAL_BUCKET);
    return { ...updated_meal, image_url: url };
  }

  async delete_meal_image(meal_id: string) {
    const meal = await this.repo.findById(meal_id);
    if (!meal)
      throw new AppError(`meal: ${meal_id} not found`, StatusCodes.NOT_FOUND);
    if (meal.image_key) await this.storage.delete(meal.image_key, MEAL_BUCKET);
    return this.repo.updateImageKey(meal_id, null);
  }
}
