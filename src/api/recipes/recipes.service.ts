import type { IRecipeRepository } from "../../repositories/interfaces/IRecipeRepository";

export class RecipeService {
  constructor(private repo: IRecipeRepository) {}

  getFeatured(type?: string) {
    return this.repo.getFeatured(new Date(), type, 4);
  }

  getRecommended(user_id: string, type?: string) {
    return this.repo.getRecommended(user_id, type, 10);
  }
}
