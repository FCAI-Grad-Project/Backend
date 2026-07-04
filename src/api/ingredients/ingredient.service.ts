import type { IIngredientRepository } from "../../repositories/interfaces/IIngredientRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type {
  CreateIngredientInput,
  UpdateIngredientInput,
  CreatePortionInput,
  UpdatePortionInput,
} from "../../models/DTOs/ingredient.types";
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import { MEAL_BUCKET } from "../../lib/s3";
import { buildMeta } from "../../utils/paginate";

const MASS_OPTIONS = [
  { unit: "g",  label: "Grams (g)",      gram_weight: 1       },
  { unit: "kg", label: "Kilograms (kg)", gram_weight: 1000    },
  { unit: "oz", label: "Ounces (oz)",    gram_weight: 28.3495 },
  { unit: "lb", label: "Pounds (lb)",    gram_weight: 453.592 },
];

function buildServingOptions(portions: { id: string; unit: string; label: string | null; gram_weight: number }[]) {
  return [
    ...MASS_OPTIONS,
    ...portions.map((p) => ({
      id:          p.id,
      unit:        p.unit,
      label:       p.label ?? `${p.unit} (${Math.round(p.gram_weight)} g)`,
      gram_weight: p.gram_weight,
    })),
  ];
}

export class IngredientService {
  constructor(
    private repo: IIngredientRepository,
    private storage: IStorageService,
  ) {}

  async get_ingredient(id: string) {
    const ingredient = await this.repo.findById(id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient with id: ${id} were not found`);
    }
    const { portions, ...rest } = ingredient as typeof ingredient & { portions?: { id: string; unit: string; label: string | null; gram_weight: number }[] };
    const withImage = await this.storage.addImageURL(rest as any, MEAL_BUCKET);
    return { ...withImage, serving_options: buildServingOptions(portions ?? []) };
  }

  async get_ingredient_by_barcode(barcode: string) {
    const ingredient = await this.repo.findByBarcode(barcode);
    if (!ingredient) {
      throw new NotFoundError(`no product found for barcode: ${barcode}`);
    }
    const { portions, ...rest } = ingredient as typeof ingredient & { portions?: { id: string; unit: string; label: string | null; gram_weight: number }[] };
    const withImage = await this.storage.addImageURL(rest as any, MEAL_BUCKET);
    return { ...withImage, serving_options: buildServingOptions(portions ?? []) };
  }

  async get_ingredients(
    page: number = 1,
    limit: number = 10,
    search?: string,
    type?: string,
  ) {
    const skip = (page - 1) * limit;
    const [ingredients, total] = await Promise.all([
      this.repo.findMany({ skip, take: Number(limit), search, type }),
      this.repo.count({ search, type }),
    ]);
    const ingredients_with_image = await Promise.all(
      ingredients.map((ing) => this.storage.addImageURL(ing, MEAL_BUCKET)),
    );
    return {
      ingredients: ingredients_with_image,
      meta: buildMeta(page, limit, total),
    };
  }

  async create_ingredient(data: CreateIngredientInput, creator: string) {
    return this.repo.create(data, creator);
  }

  async update_ingredient(id: string, data: UpdateIngredientInput) {
    const ingredient = await this.repo.update(id, data);
    return this.storage.addImageURL(ingredient, MEAL_BUCKET);
  }

  async delete_ingredient(id: string) {
    const ingredient = await this.repo.delete(id);
    if (ingredient.image_key) {
      await this.storage.delete(ingredient.image_key, MEAL_BUCKET);
    }
    return ingredient;
  }

  async get_ingredient_alts(id: string) {
    return this.repo.findAlternatives(id);
  }

  async create_alt_ingredient(id: string, alternative_ids: string[]) {
    const found = await this.repo.findManyByIds(alternative_ids);
    if (found.length !== alternative_ids.length) {
      throw new NotFoundError("One or more ingredient IDs not found");
    }
    if (alternative_ids.includes(id)) {
      throw new BadRequestError("An ingredient cannot be its own alternative");
    }
    const pairs = alternative_ids.flatMap((alt_id) => [
      { ingredient_id: id, alt_ingredient_id: alt_id },
      { ingredient_id: alt_id, alt_ingredient_id: id },
    ]);
    await this.repo.createAlternativePairs(pairs);
  }

  async delete_ingredient_alt(id: string, alt_id: string) {
    await this.repo.deleteAlternativePair(id, alt_id);
  }

  async upload_ing_image(ing_id: string, user_id: string, file: any) {
    const ingredient = await this.repo.findById(ing_id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient id: ${ing_id} not found`);
    }
    if (ingredient.image_key) {
      await this.storage.delete(ingredient.image_key, MEAL_BUCKET);
    }
    const key = await this.storage.upload(
      user_id,
      file!.buffer,
      file!.mimetype,
      MEAL_BUCKET,
    );
    if (!key)
      throw new AppError("could not upload image", StatusCodes.BAD_GATEWAY);
    const updated = await this.repo.updateImageKey(ing_id, key);
    return this.storage.addImageURL(updated, MEAL_BUCKET);
  }

  async delete_ing_image(ing_id: string) {
    const ingredient = await this.repo.findById(ing_id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient id: ${ing_id} not found`);
    }
    if (ingredient.image_key) {
      await this.storage.delete(ingredient.image_key, MEAL_BUCKET);
    }
    return this.repo.updateImageKey(ing_id, null);
  }

  async get_users_fav_ingredients(user_id: string) {
    return this.repo.getUserFavorites(user_id);
  }

  async favorite(user_id: string, ingredient_id: string) {
    const ingredient = await this.repo.findById(ingredient_id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient id: ${ingredient_id} not found`);
    }
    await this.repo.upsertFavorite(user_id, ingredient_id);
  }

  async unfavorite(user_id: string, ingredient_id: string) {
    const ingredient = await this.repo.findById(ingredient_id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient id: ${ingredient_id} not found`);
    }
    await this.repo.deleteFavorite(user_id, ingredient_id);
  }

  // --- Portions (measurable units) ---

  async get_portions(ingredient_id: string) {
    const ingredient = await this.repo.findById(ingredient_id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient id: ${ingredient_id} not found`);
    }
    return this.repo.findPortions(ingredient_id);
  }

  async create_portion(ingredient_id: string, data: CreatePortionInput) {
    const ingredient = await this.repo.findById(ingredient_id);
    if (!ingredient) {
      throw new NotFoundError(`ingredient id: ${ingredient_id} not found`);
    }
    const existing = await this.repo.findPortions(ingredient_id);
    if (existing.some((p) => p.unit === data.unit)) {
      throw new ConflictError(
        `a portion with unit "${data.unit}" already exists for this ingredient`,
      );
    }
    return this.repo.createPortion(ingredient_id, data);
  }

  async update_portion(
    ingredient_id: string,
    portion_id: string,
    data: UpdatePortionInput,
  ) {
    const portion = await this.repo.findPortionById(portion_id);
    if (!portion || portion.ingredient_id !== ingredient_id) {
      throw new NotFoundError(`portion id: ${portion_id} not found`);
    }
    if (data.unit && data.unit !== portion.unit) {
      const existing = await this.repo.findPortions(ingredient_id);
      if (existing.some((p) => p.unit === data.unit)) {
        throw new ConflictError(
          `a portion with unit "${data.unit}" already exists for this ingredient`,
        );
      }
    }
    return this.repo.updatePortion(portion_id, data);
  }

  async delete_portion(ingredient_id: string, portion_id: string) {
    const portion = await this.repo.findPortionById(portion_id);
    if (!portion || portion.ingredient_id !== ingredient_id) {
      throw new NotFoundError(`portion id: ${portion_id} not found`);
    }
    await this.repo.deletePortion(portion_id);
  }

  async get_recent_ingredients(user_id: string, limit: number = 10) {
    const ingredients = await this.repo.getRecentDistinct(user_id, limit);
    return Promise.all(
      ingredients.map(async ({ last_used, ...ing }) => ({
        ...(await this.storage.addImageURL(ing as any, MEAL_BUCKET)),
        last_used,
      })),
    );
  }

  async get_users_history(
    user_id: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const skip = (page - 1) * limit;
    const [entries, total] = await Promise.all([
      this.repo.getHistory(user_id, skip, limit),
      this.repo.countHistory(user_id),
    ]);

    const history = await Promise.all(
      entries.map(async ({ ingredient, ...rest }) => ({
        ...rest,
        ingredient: ingredient
          ? await this.storage.addImageURL(ingredient, MEAL_BUCKET)
          : null,
      })),
    );

    return {
      history,
      meta: buildMeta(page, limit, total),
    };
  }
}
