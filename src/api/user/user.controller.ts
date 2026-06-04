import type { Request, Response } from "express";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import logger from "../../utils/logger";
import * as userDto from "../../models/DTOs/index";
import * as profileDto from "../../models/DTOs/profile.types";
import * as settingsDto from "../../models/DTOs/settings.types";
import * as allergiesDto from "../../models/DTOs/allergies.types";
import * as preferencesDto from "../../models/DTOs/preferences.types";
import type { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type { INotificationService } from "../../interfaces/INotificationService";
import { USER_BUCKET } from "../../lib/s3";

function calculateAge(dateOfBirth: string | Date): number {
  const dob = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const hasHadBirthdayThisYear =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());
  if (!hasHadBirthdayThisYear) age--;
  return age;
}

export class UserController {
  constructor(
    private userRepo: PrismaUserRepository,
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
        age: calculateAge(user.profile.date_of_birth),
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
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  updateProfile = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const payload: profileDto.UpdateProfileRequest = req.body;
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  getSettings = async (req: Request, res: Response) => {
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  updateSettings = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const payload: settingsDto.UpdateSettingsRequest = req.body;

    const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const field of [
      "breakfast_time",
      "lunch_time",
      "dinner_time",
    ] as const) {
      const val = payload[field];
      if (val !== undefined && !TIME_RE.test(val)) {
        return sendError({
          res,
          statusCode: StatusCodes.BAD_REQUEST,
          message: `${field} must be in HH:MM 24-hour format`,
        });
      }
    }

    const settings = await this.userRepo.updateSettings(userId, {
      ...(payload.breakfast_reminder !== undefined && {
        breakfast_reminder: payload.breakfast_reminder,
      }),
      ...(payload.breakfast_time !== undefined && {
        breakfast_time: payload.breakfast_time,
      }),
      ...(payload.lunch_reminder !== undefined && {
        lunch_reminder: payload.lunch_reminder,
      }),
      ...(payload.lunch_time !== undefined && {
        lunch_time: payload.lunch_time,
      }),
      ...(payload.dinner_reminder !== undefined && {
        dinner_reminder: payload.dinner_reminder,
      }),
      ...(payload.dinner_time !== undefined && {
        dinner_time: payload.dinner_time,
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
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: {
        goal_ml: settings.water_goal_ml,
        cup_size_ml: settings.water_cup_size_ml,
      },
    });
  };

  updateWaterSettings = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const { goal_ml, cup_size_ml } = req.body as {
      goal_ml?: number;
      cup_size_ml?: number;
    };

    if (goal_ml !== undefined && goal_ml <= 0)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "goal_ml must be positive",
      });
    if (cup_size_ml !== undefined && cup_size_ml <= 0)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "cup_size_ml must be positive",
      });

    const settings = await this.userRepo.updateSettings(userId, {
      ...(goal_ml !== undefined && { water_goal_ml: goal_ml }),
      ...(cup_size_ml !== undefined && { water_cup_size_ml: cup_size_ml }),
    });
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: {
        goal_ml: settings.water_goal_ml,
        cup_size_ml: settings.water_cup_size_ml,
      },
    });
  };

  getAllergies = async (req: Request, res: Response) => {
    try {
      const allergies = await this.userRepo.getAllergies(req.user!.id);
      return sendSuccess<allergiesDto.ListAllergiesResponse>({
        res,
        data: { allergies },
        statusCode: StatusCodes.OK,
        message: "Allergies fetched successfully.",
      });
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  addAllergies = async (req: Request, res: Response) => {
    try {
      const payload: allergiesDto.AddAllergyRequest = req.body;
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  deleteAllergies = async (req: Request, res: Response) => {
    const allergyId = req.params.allergy_id;
    const userId = req.user!.id;
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  getPreferences = async (req: Request, res: Response) => {
    try {
      const preferences = await this.userRepo.getPreferences(req.user!.id);
      return sendSuccess({
        res,
        data: preferences,
        statusCode: StatusCodes.OK,
      });
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  addPreferences = async (req: Request, res: Response) => {
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  uploadAvatar = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    if (!req.file)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "No image file provided.",
      });
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };

  deletePreferences = async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const ingredientId = req.params.ingredient_id;
    try {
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
    } catch (err) {
      return sendError({
        res,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        errors: [err as Error],
      });
    }
  };
}
