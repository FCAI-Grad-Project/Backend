export type RecipeCard = {
  id: string;
  name: string;
  type: string;
  image_key: string | null;
  estimated_time_to_prepare_min: number;
  recipe_instructions: string | null;
  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
  serving_size: number;
  serving_unit: string;
  calories: number;
  tags: { id: string; name: string }[];
  ingredients: {
    id: string;
    name: string;
    emoji: string | null;
    quantity: number;
    unit: string;
  }[];
};

export interface IRecipeRepository {
  getFeatured(date: Date, type?: string, count?: number): Promise<RecipeCard[]>;
  getRecommended(user_id: string, type?: string, count?: number): Promise<RecipeCard[]>;
}
