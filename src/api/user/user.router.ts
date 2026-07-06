import express, { Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { UserController } from "./user.controller";
import { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import { S3StorageService } from "../../lib/s3.adapter";
import { ReminderNotificationService } from "../../lib/notification.adapter";
import { db } from "../../lib/db";
import { validateRequest } from "../../middleware/validateRequest";
import { updateProfileSchema } from "../../models/DTOs/profile.types";
import {
  updateSettingsSchema,
  updateWaterSettingsSchema,
} from "../../models/DTOs/settings.types";
import { addAllergySchema } from "../../models/DTOs/allergies.types";
import { updatePreferenceSchema } from "../../models/DTOs/preferences.types";
import { upload } from "../../middleware/upload.handler";

export const userRouter: Router = express.Router();

const userRepo = new PrismaUserRepository(db);
const ctrl = new UserController(
  userRepo,
  new S3StorageService(),
  new ReminderNotificationService(userRepo),
);

userRouter.get("/me", auth_middleware, ctrl.getUser);
userRouter.put(
  "/me/profile",
  auth_middleware,
  validateRequest(updateProfileSchema),
  ctrl.updateProfile,
);
userRouter.put(
  "/me/avatar",
  auth_middleware,
  upload.single("image"),
  ctrl.uploadAvatar,
);
userRouter.delete("/me/avatar", auth_middleware, ctrl.deleteAvatar);

userRouter.get("/me/settings", auth_middleware, ctrl.getSettings);
userRouter.patch(
  "/me/settings",
  auth_middleware,
  validateRequest(updateSettingsSchema),
  ctrl.updateSettings,
);
userRouter.get("/me/water-settings", auth_middleware, ctrl.getWaterSettings);
userRouter.put(
  "/me/water-settings",
  auth_middleware,
  validateRequest(updateWaterSettingsSchema),
  ctrl.updateWaterSettings,
);
userRouter.get("/allergies", auth_middleware, ctrl.getAllAllergyOptions);
userRouter.get("/me/allergies", auth_middleware, ctrl.getAllergies);
userRouter.post(
  "/me/allergies",
  auth_middleware,
  validateRequest(addAllergySchema),
  ctrl.addAllergies,
);
userRouter.delete(
  "/me/allergies/:allergy_id",
  auth_middleware,
  ctrl.deleteAllergies,
);
userRouter.get("/me/preferences", auth_middleware, ctrl.getPreferences);
userRouter.post(
  "/me/preferences",
  auth_middleware,
  validateRequest(updatePreferenceSchema),
  ctrl.addPreferences,
);
userRouter.delete(
  "/me/preferences/:ingredient_id",
  auth_middleware,
  ctrl.deletePreferences,
);
