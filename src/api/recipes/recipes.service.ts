import type { IRecipeRepository, RecipeCard } from "../../repositories/interfaces/IRecipeRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import { MEAL_BUCKET } from "../../lib/s3";

export class RecipeService {
  constructor(
    private repo: IRecipeRepository,
    private storage: IStorageService,
  ) {}

  private withImageUrl(cards: RecipeCard[]) {
    return Promise.all(cards.map((c) => this.storage.addImageURL(c, MEAL_BUCKET)));
  }

  async getFeatured(type?: string) {
    const meals = await this.repo.getFeatured(new Date(), type, 4);
    return this.withImageUrl(meals);
  }

  async getRecommended(user_id: string, type?: string) {
    const meals = await this.repo.getRecommended(user_id, type, 10);
    return this.withImageUrl(meals);
  }
}
