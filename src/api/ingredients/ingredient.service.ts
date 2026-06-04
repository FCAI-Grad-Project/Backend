import type { PrismaIngredientRepository } from "../../repositories/prisma/PrismaIngredientRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type {
  CreateIngredientInput,
  UpdateIngredientInput,
} from "../../models/DTOs/ingredient.types";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import { MEAL_BUCKET } from "../../lib/s3";

export class IngredientService {
  constructor(
    private repo: PrismaIngredientRepository,
    private storage: IStorageService,
  ) {}

  async get_ingredient(id: string) {
    const ingredient = await this.repo.findById(id);
    if (!ingredient) {
      throw new AppError(
        `ingredient with id: ${id} were not found`,
        StatusCodes.NOT_FOUND,
      );
    }
    return this.storage.addImageURL(ingredient, MEAL_BUCKET);
  }

  async get_ingredient_by_barcode(barcode: string) {
    const ingredient = await this.repo.findByBarcode(barcode);
    if (!ingredient) {
      throw new AppError(
        `no product found for barcode: ${barcode}`,
        StatusCodes.NOT_FOUND,
      );
    }
    return this.storage.addImageURL(ingredient, MEAL_BUCKET);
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
    await this.repo.createAlternativePairs(pairs);
  }

  async delete_ingredient_alt(id: string, alt_id: string) {
    await this.repo.deleteAlternativePair(id, alt_id);
  }

  async upload_ing_image(ing_id: string, user_id: string, file: any) {
    const ingredient = await this.repo.findById(ing_id);
    if (!ingredient) {
      throw new AppError(
        `ingredient id: ${ing_id} not found`,
        StatusCodes.NOT_FOUND,
      );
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
      throw new AppError(
        `ingredient id: ${ing_id} not found`,
        StatusCodes.NOT_FOUND,
      );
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
      throw new AppError(
        `ingredient id: ${ingredient_id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }
    await this.repo.upsertFavorite(user_id, ingredient_id);
  }

  async unfavorite(user_id: string, ingredient_id: string) {
    const ingredient = await this.repo.findById(ingredient_id);
    if (!ingredient) {
      throw new AppError(
        `ingredient id: ${ingredient_id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }
    await this.repo.deleteFavorite(user_id, ingredient_id);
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
