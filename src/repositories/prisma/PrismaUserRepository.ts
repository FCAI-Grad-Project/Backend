import type { PrismaClient, Prisma, Severity } from "@prisma/client";
import type { IUserRepository, UpdateProfileData } from "../interfaces/IUserRepository";

export class PrismaUserRepository implements IUserRepository {
  constructor(private db: PrismaClient) {}

  findById(user_id: string) {
    return this.db.user.findUnique({
      where: { id: user_id },
      include: { profile: true },
    });
  }

  async updateProfile(user_id: string, data: UpdateProfileData) {
    return this.db.userProfile.update({
      where: { user_id },
      data: data as Prisma.UserProfileUpdateInput,
    });
  }

  async updateAvatarKey(user_id: string, key: string | null): Promise<void> {
    await this.db.userProfile.update({
      where: { user_id },
      data: { image_key: key },
    });
  }

  getAvatarKey(user_id: string) {
    return this.db.userProfile.findUnique({
      where: { user_id },
      select: { image_key: true },
    });
  }

  getSettings(user_id: string) {
    return this.db.userSettings.findUnique({ where: { user_id } });
  }

  async updateSettings(user_id: string, data: any) {
    return this.db.userSettings.update({ where: { user_id }, data });
  }

  getWaterSettings(user_id: string) {
    return this.db.userSettings.findUnique({
      where: { user_id },
      select: { water_goal_ml: true, water_cup_size_ml: true },
    });
  }

  getAllAllergies() {
    return this.db.allergy.findMany({
      select: { id: true, name: true, description: true },
      orderBy: { name: "asc" },
    });
  }

  getAllergies(user_id: string) {
    return this.db.userAllergy.findMany({
      where: { user_id },
      select: { allergy: true, severity: true },
    });
  }

  findAllergyById(allergy_id: string) {
    return this.db.allergy.findUnique({ where: { id: allergy_id } });
  }

  async addAllergy(user_id: string, allergy_id: string, severity?: string) {
    return this.db.userAllergy.create({
      data: {
        user_id,
        allergy_id,
        ...(severity && { severity: severity as Severity }),
      },
      select: { allergy: true, severity: true },
    });
  }

  findAllergy(user_id: string, allergy_id: string) {
    return this.db.userAllergy.findUnique({
      where: { user_id_allergy_id: { user_id, allergy_id } },
    });
  }

  async removeAllergy(user_id: string, allergy_id: string): Promise<void> {
    await this.db.userAllergy.deleteMany({ where: { user_id, allergy_id } });
  }

  getPreferences(user_id: string) {
    return this.db.userIngredientPreference.findMany({
      where: { user_id },
      select: {
        ingredient: { select: { id: true, name: true } },
        is_disliked: true,
      },
    });
  }

  async addPreference(
    user_id: string,
    ingredient_id: string,
    is_disliked: boolean,
  ) {
    return this.db.userIngredientPreference.create({
      data: { user_id, ingredient_id, is_disliked },
      select: { ingredient_id: true, is_disliked: true },
    });
  }

  findPreference(user_id: string, ingredient_id: string) {
    return this.db.userIngredientPreference.findUnique({
      where: { user_id_ingredient_id: { user_id, ingredient_id } },
    });
  }

  async removePreference(
    user_id: string,
    ingredient_id: string,
  ): Promise<void> {
    await this.db.userIngredientPreference.deleteMany({
      where: { user_id, ingredient_id },
    });
  }

  async deleteAccount(user_id: string): Promise<void> {
    await this.db.user.delete({ where: { id: user_id } });
  }

  findProfileWithSettings(user_id: string) {
    return this.db.userProfile.findUnique({
      where: { user_id },
      include: {
        user: {
          select: {
            settings: {
              select: {
                notifications_enabled: true,
                meal_reminders_enabled: true,
                breakfast_time: true,
                lunch_time: true,
                dinner_time: true,
                water_reminder_enabled: true,
                water_goal_ml: true,
                water_cup_size_ml: true,
              },
            },
          },
        },
      },
    }) as any;
  }
}
