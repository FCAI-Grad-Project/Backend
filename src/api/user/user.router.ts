import express, { Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import * as userController from "./user.controller";
import { validateRequest } from "../../middleware/validateRequest";
import { userProfileSchema } from "../../models/DTOs";
import { upload } from "../../middleware/upload.handler";

export const userRouter: Router = express.Router();

userRouter.get("/me", auth_middleware, userController.getUser);

userRouter.put("/me/profile", auth_middleware, userController.updateProfile);

userRouter.put(
  "/me/avatar",
  auth_middleware,
  upload.single("image"),
  userController.uploadAvatar,
);

userRouter.get("/me/settings", auth_middleware, userController.getSettings);
userRouter.patch(
  "/me/settings",
  auth_middleware,
  userController.updateSettings,
);

userRouter.get(
  "/me/water-settings",
  auth_middleware,
  userController.getWaterSettings,
);
userRouter.put(
  "/me/water-settings",
  auth_middleware,
  userController.updateWaterSettings,
);

userRouter.get("/me/allergies", auth_middleware, userController.getAllergies);
userRouter.post("/me/allergies", auth_middleware, userController.addAllergies);
userRouter.delete(
  "/me/allergies/:allergy_id",
  auth_middleware,
  userController.deleteAllergies,
);

userRouter.get(
  "/me/preferences",
  auth_middleware,
  userController.getPreferences,
);
userRouter.post(
  "/me/preferences",
  auth_middleware,
  userController.addPreferences,
);
userRouter.delete(
  "/me/preferences/:ingredient_id",
  auth_middleware,
  userController.deletePreferences,
);
