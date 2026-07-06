import type { Request, Response } from "express";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import logger from "../../utils/logger";
import * as userDto from "../../models/DTOs/index";
import * as profileDto from "../../models/DTOs/profile.types";
import * as settingsDto from "../../models/DTOs/settings.types";
import * as allergiesDto from "../../models/DTOs/allergies.types";
import * as preferencesDto from "../../models/DTOs/preferences.types";
import type { IUserRepository } from "../../repositories/interfaces/IUserRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type { INotificationService } from "../../interfaces/INotificationService";
import { USER_BUCKET } from "../../lib/s3";
import { deriveAge } from "../../utils/equations";

export class UserController {
  constructor(
    private userRepo: IUserRepository,
    private storage: IStorageService,
    private notifications: INotificationService,
  ) {}

  private async formatUserProfile(
    user: any,
  ): Promise<userDto.UserProfileResponse> {
    if (!user.profile) throw new Error("User profile not found");
    return {
      id: user.id,
      email: user.email,
      profile: {
        name: user.profile.name,
        image_url: user.profile.image_key
          ? await this.storage.getPresignedUrl(
              user.profile.image_key,
              USER_BUCKET,
            )
          : null,
        gender: user.profile.gender,
        date_of_birth:
          user.profile.date_of_birth.toISOString().split("T")[0] ?? "",
        age: deriveAge(user.profile.date_of_birth),
        height: user.profile.height,
        weight: user.profile.weight,
        waist_cm: user.profile.waist_cm,
        activity_level: user.profile.activity_level,
        progress_pace: user.profile.progress_pace,
        cooking_skill: user.profile.cooking_skill,
        body_type: user.profile.body_type,
        time_zone: user.profile.time_zone,
      },
    };
  }

  getUser = async (req: Request, res: Response) => {
    const user = await this.userRepo.findById(req.user!.id);
    if (!user) {
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: `user with id ${req.user!.id} not found.`,
      });
    }
    const fullUser = await this.formatUserProfile(user);
    return sendSuccess<userDto.UserProfileResponse>({
      res,
      data: fullUser,
      message: "User fetched successfully.",
      statusCode: StatusCodes.OK,
    });
  };

  updateProfile = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const payload: profileDto.UpdateProfileRequest = req.body;
    const existing = await this.userRepo.findById(userId);
    if (!existing) {
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: `user with id ${userId} not found.`,
      });
    }

    const updatedData: any = {};
    if (payload.activity_level !== undefined)
      updatedData.activity_level = payload.activity_level;
    if (payload.cooking_skill !== undefined)
      updatedData.cooking_skill = payload.cooking_skill;
    if (payload.date_of_birth !== undefined)
      updatedData.date_of_birth = new Date(payload.date_of_birth);
    if (payload.gender !== undefined) updatedData.gender = payload.gender;
    if (payload.height !== undefined) updatedData.height = payload.height;
    if (payload.name !== undefined) updatedData.name = payload.name;
    if (payload.progress_pace !== undefined)
      updatedData.progress_pace = payload.progress_pace;
    if (payload.time_zone !== undefined)
      updatedData.time_zone = payload.time_zone;
    if (payload.weight !== undefined) updatedData.weight = payload.weight;

    if (payload.waist_cm !== undefined) updatedData.waist_cm = payload.waist_cm;
    if (payload.body_type !== undefined)
      updatedData.body_type = payload.body_type;
    if (payload.image_url !== undefined)
      updatedData.image_url = payload.image_url;

    const updatedProfile = await this.userRepo.updateProfile(
      userId,
      updatedData,
    );

    if (payload.time_zone !== undefined) {
      this.notifications
        .publish_reminder_preferences(userId)
        .catch((err) =>
          logger.error(
            `Failed to publish reminder preferences for ${userId}: ${err}`,
          ),
        );
    }

    return sendSuccess<profileDto.UpdateProfileResponse>({
      res,
      data: { profile: updatedProfile as any },
      statusCode: StatusCodes.OK,
      message: "Profile fields updated successfully.",
    });
  };

  getSettings = async (req: Request, res: Response) => {
    const settings = await this.userRepo.getSettings(req.user!.id);
    if (!settings)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "user not found",
      });
    return sendSuccess<settingsDto.SettingsResponse>({
      res,
      data: settings,
      statusCode: StatusCodes.OK,
      message: "Settings fetched successfully.",
    });
  };

  updateSettings = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const payload: settingsDto.UpdateSettingsRequest = req.body;

    const settings = await this.userRepo.updateSettings(userId, {
      ...(payload.notifications_enabled !== undefined && {
        notifications_enabled: payload.notifications_enabled,
      }),
      ...(payload.meal_reminders_enabled !== undefined && {
        meal_reminders_enabled: payload.meal_reminders_enabled,
      }),
      ...(payload.breakfast_time !== undefined && {
        breakfast_time: payload.breakfast_time,
      }),
      ...(payload.lunch_time !== undefined && {
        lunch_time: payload.lunch_time,
      }),
      ...(payload.dinner_time !== undefined && {
        dinner_time: payload.dinner_time,
      }),
      ...(payload.water_reminder_enabled !== undefined && {
        water_reminder_enabled: payload.water_reminder_enabled,
      }),
    });

    this.notifications
      .publish_reminder_preferences(userId)
      .catch((err) =>
        logger.error(
          `Failed to publish reminder preferences for ${userId}: ${err}`,
        ),
      );

    return sendSuccess<settingsDto.UpdateSettingsResponse>({
      res,
      data: { settings },
      statusCode: StatusCodes.OK,
      message: "Settings updated successfully.",
    });
  };

  getWaterSettings = async (req: Request, res: Response) => {
    const settings = await this.userRepo.getWaterSettings(req.user!.id);
    if (!settings)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "Settings not found",
      });
    return sendSuccess<settingsDto.WaterSettingsResponse>({
      res,
      statusCode: StatusCodes.OK,
      data: {
        goal_ml: settings.water_goal_ml ?? 2000,
        cup_size_ml: settings.water_cup_size_ml ?? 250,
      },
    });
  };

  updateWaterSettings = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const { goal_ml, cup_size_ml } =
      req.body as settingsDto.UpdateWaterSettingsRequest;

    const settings = await this.userRepo.updateSettings(userId, {
      ...(goal_ml !== undefined && { water_goal_ml: goal_ml }),
      ...(cup_size_ml !== undefined && { water_cup_size_ml: cup_size_ml }),
    });

    this.notifications
      .publish_reminder_preferences(userId)
      .catch((err) =>
        logger.error(
          `Failed to publish reminder preferences for ${userId}: ${err}`,
        ),
      );

    return sendSuccess<settingsDto.WaterSettingsResponse>({
      res,
      statusCode: StatusCodes.OK,
      data: {
        goal_ml: settings.water_goal_ml ?? 2000,
        cup_size_ml: settings.water_cup_size_ml ?? 250,
      },
    });
  };

  getAllAllergyOptions = async (_req: Request, res: Response) => {
    const allergies = await this.userRepo.getAllAllergies();
    return sendSuccess({
      res,
      data: { allergies },
      statusCode: StatusCodes.OK,
      message: "Allergy catalog fetched successfully.",
    });
  };

  getAllergies = async (req: Request, res: Response) => {
    const allergies = await this.userRepo.getAllergies(req.user!.id);
    return sendSuccess<allergiesDto.ListAllergiesResponse>({
      res,
      data: { allergies },
      statusCode: StatusCodes.OK,
      message: "Allergies fetched successfully.",
    });
  };

  addAllergies = async (req: Request, res: Response) => {
    const payload: allergiesDto.AddAllergyRequest = req.body;
    const existingAllergy = await this.userRepo.findAllergyById(
      payload.allergy_id,
    );
    if (!existingAllergy) {
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: `Allergy with id ${payload.allergy_id} was not found`,
      });
    }
    const allergy = await this.userRepo.addAllergy(
      req.user!.id,
      payload.allergy_id,
      payload.severity,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Allergy added successfully.",
      data: allergy,
    });
  };

  deleteAllergies = async (req: Request, res: Response) => {
    const allergyId = req.params.allergy_id;
    const userId = req.user!.id;

    if (!allergyId || Array.isArray(allergyId))
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid allergy ID",
      });

    const allergy = await this.userRepo.findAllergy(userId, allergyId);
    if (!allergy)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "No allergies were found to be deleted.",
      });

    await this.userRepo.removeAllergy(userId, allergyId);
    return sendSuccess<allergiesDto.RemoveAllergyResponse>({
      res,
      message: `${allergyId} was removed succesfully`,
      statusCode: StatusCodes.OK,
    });
  };

  getPreferences = async (req: Request, res: Response) => {
    const preferences = await this.userRepo.getPreferences(req.user!.id);
    return sendSuccess({
      res,
      data: preferences,
      statusCode: StatusCodes.OK,
    });
  };

  addPreferences = async (req: Request, res: Response) => {
    const payload: preferencesDto.UpdatePreferenceRequest = req.body;
    const preference = await this.userRepo.addPreference(
      req.user!.id,
      payload.ingredient_id,
      payload.is_disliked,
    );
    return sendSuccess({
      res,
      data: preference,
      statusCode: StatusCodes.OK,
      message: "Prefrence added successfully.",
    });
  };

  uploadAvatar = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    if (!req.file)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "No image file provided.",
      });
    const profile = await this.userRepo.getAvatarKey(userId);
    if (!profile)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "User profile not found.",
      });

    if (profile.image_key)
      await this.storage.delete(profile.image_key, USER_BUCKET);

    const newKey = await this.storage.upload(
      userId,
      req.file.buffer,
      req.file.mimetype,
      USER_BUCKET,
    );
    await this.userRepo.updateAvatarKey(userId, newKey);
    const image_url = await this.storage.getPresignedUrl(newKey, USER_BUCKET);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Avatar uploaded successfully.",
      data: { image_url },
    });
  };

  deleteAvatar = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const profile = await this.userRepo.getAvatarKey(userId);
    if (!profile)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "User profile not found.",
      });

    if (!profile.image_key)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "No avatar to delete.",
      });

    await this.storage.delete(profile.image_key, USER_BUCKET);
    await this.userRepo.updateAvatarKey(userId, null);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Avatar deleted successfully.",
    });
  };

  deletePreferences = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const ingredientId = req.params.ingredient_id;
    if (!ingredientId || Array.isArray(ingredientId))
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid ingredient ID",
      });
    await this.userRepo.removePreference(userId, ingredientId);
    return sendSuccess<preferencesDto.RemovePreferenceResponse>({
      res,
      statusCode: StatusCodes.OK,
      message: "Ingredient was successfully removed.",
    });
  };
}
