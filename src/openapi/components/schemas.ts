import { z } from "zod";
import { registry } from "../setup";

// --- Auth ------------------------------------------------------------------

export const LoginRequest = registry.register(
  "LoginRequest",
  z.object({
    email: z.string().email().openapi({ example: "user@fitebite.com" }),
    password: z.string().min(1).openapi({ example: "password123" }),
  }).openapi("LoginRequest"),
);

export const RegisterRequest = registry.register(
  "RegisterRequest",
  z.object({
    email: z.string().email().openapi({ example: "user@fitebite.com" }),
    password: z.string().min(8).openapi({ example: "password123" }),
  }).openapi("RegisterRequest"),
);

export const RefreshTokenRequest = registry.register(
  "RefreshTokenRequest",
  z.object({
    refresh_token: z.string().min(1).openapi({ example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }),
  }).openapi("RefreshTokenRequest"),
);

export const LogoutRequest = registry.register(
  "LogoutRequest",
  z.object({
    refresh_token: z.string().min(1),
  }).openapi("LogoutRequest"),
);

export const ForgotPasswordRequest = registry.register(
  "ForgotPasswordRequest",
  z.object({
    email: z.string().email().openapi({ example: "user@fitebite.com" }),
  }).openapi("ForgotPasswordRequest"),
);

export const ResetPasswordRequest = registry.register(
  "ResetPasswordRequest",
  z.object({
    token: z.string().min(1),
    new_password: z.string().min(8).openapi({ example: "newpassword123" }),
  }).openapi("ResetPasswordRequest"),
);

export const RequestEmailVerifyRequest = registry.register(
  "RequestEmailVerifyRequest",
  z.object({
    email: z.string().email().openapi({ example: "user@fitebite.com" }),
  }).openapi("RequestEmailVerifyRequest"),
);

export const VerifyEmailRequest = registry.register(
  "VerifyEmailRequest",
  z.object({
    token: z.string().min(1),
  }).openapi("VerifyEmailRequest"),
);

export const ChangePasswordRequest = registry.register(
  "ChangePasswordRequest",
  z.object({
    current_password: z.string().min(1),
    new_password: z.string().min(8),
  }).openapi("ChangePasswordRequest"),
);

export const GoogleTokenRequest = registry.register(
  "GoogleTokenRequest",
  z.object({
    id_token: z.string().min(1),
  }).openapi("GoogleTokenRequest"),
);

// --- Meals -----------------------------------------------------------------

const MealTypeEnum = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);

const MealIngredientInput = z.object({
  ingredient_id: z.string().cuid(),
  quantity: z.number().positive(),
  unit: z.string().min(1).max(30),
});

export const CreateMealRequest = registry.register(
  "CreateMealRequest",
  z.object({
    name: z.string().min(1).max(120).openapi({ example: "Grilled Chicken Salad" }),
    description: z.string().max(500).optional(),
    type: MealTypeEnum,
    protein_grams: z.number().nonnegative().optional().openapi({ example: 35 }),
    carb_grams: z.number().nonnegative().optional().openapi({ example: 20 }),
    fat_grams: z.number().nonnegative().optional().openapi({ example: 12 }),
    serving_size: z.number().positive().openapi({ example: 300 }),
    serving_unit: z.string().min(1).max(30).openapi({ example: "g" }),
    estimated_time_to_prepare_min: z.number().int().nonnegative().openapi({ example: 15 }),
    recipe_instructions: z.string().optional(),
    is_public: z.boolean().optional().default(false),
    ingredients: z.array(MealIngredientInput).optional(),
    tag_ids: z.array(z.string().cuid()).optional(),
  }).openapi("CreateMealRequest"),
);

export const UpdateMealRequest = registry.register(
  "UpdateMealRequest",
  z.object({
    name: z.string().min(1).max(120).optional(),
    description: z.string().max(500).optional(),
    type: MealTypeEnum.optional(),
    protein_grams: z.number().nonnegative().optional(),
    carb_grams: z.number().nonnegative().optional(),
    fat_grams: z.number().nonnegative().optional(),
    serving_size: z.number().positive().optional(),
    serving_unit: z.string().min(1).max(30).optional(),
    estimated_time_to_prepare_min: z.number().int().nonnegative().optional(),
    recipe_instructions: z.string().optional(),
    is_public: z.boolean().optional(),
    ingredients: z.array(MealIngredientInput).optional(),
    tag_ids: z.array(z.string().cuid()).optional(),
  }).openapi("UpdateMealRequest"),
);

export const CreateTagRequest = registry.register(
  "CreateTagRequest",
  z.object({
    name: z.string().min(1).max(120).openapi({ example: "High Protein" }),
    description: z.string().max(500).optional(),
  }).openapi("CreateTagRequest"),
);

export const UpdateTagRequest = registry.register(
  "UpdateTagRequest",
  z.object({
    name: z.string().min(1).max(120).optional(),
    description: z.string().max(500).optional(),
  }).openapi("UpdateTagRequest"),
);

export const MealNoteRequest = registry.register(
  "MealNoteRequest",
  z.object({
    note: z.string().min(1).openapi({ example: "Great post-workout meal" }),
  }).openapi("MealNoteRequest"),
);

// --- Ingredients -----------------------------------------------------------

export const CreateIngredientRequest = registry.register(
  "CreateIngredientRequest",
  z.object({
    name: z.string().min(1).max(100).openapi({ example: "Chicken Breast" }),
    barcode: z.string().max(50).optional().nullable(),
    brand: z.string().max(100).optional().nullable(),
    protein_per_100g: z.number().nonnegative().openapi({ example: 31 }),
    fat_per_100g: z.number().nonnegative().openapi({ example: 3.6 }),
    carbs_per_100g: z.number().nonnegative().openapi({ example: 0 }),
    calories_per_100g: z.number().nonnegative().openapi({ example: 165 }),
    ingredient_type_id: z.string().cuid(),
    alternative_ids: z.array(z.string().cuid()).optional(),
  }).openapi("CreateIngredientRequest"),
);

export const UpdateIngredientRequest = registry.register(
  "UpdateIngredientRequest",
  z.object({
    name: z.string().min(1).max(100).optional(),
    barcode: z.string().max(50).optional().nullable(),
    brand: z.string().max(100).optional().nullable(),
    protein_per_100g: z.number().nonnegative().optional(),
    fat_per_100g: z.number().nonnegative().optional(),
    carbs_per_100g: z.number().nonnegative().optional(),
    calories_per_100g: z.number().nonnegative().optional(),
    ingredient_type_id: z.string().cuid().optional(),
    alternative_ids: z.array(z.string().cuid()).optional(),
  }).openapi("UpdateIngredientRequest"),
);

export const AddAlternativesRequest = registry.register(
  "AddAlternativesRequest",
  z.object({
    alternative_ids: z.array(z.string().cuid()).min(1).max(20),
  }).openapi("AddAlternativesRequest"),
);

export const CreatePortionRequest = registry.register(
  "CreatePortionRequest",
  z.object({
    unit: z.string().min(1).max(30).openapi({ example: "pcs" }),
    label: z.string().min(1).max(60).optional().openapi({ example: "Slice" }),
    gram_weight: z.number().positive().openapi({ example: 50 }),
  }).openapi("CreatePortionRequest"),
);

export const UpdatePortionRequest = registry.register(
  "UpdatePortionRequest",
  z.object({
    unit: z.string().min(1).max(30).optional(),
    label: z.string().min(1).max(60).optional().nullable(),
    gram_weight: z.number().positive().optional(),
  }).openapi("UpdatePortionRequest"),
);

// --- Daily Logs ------------------------------------------------------------

const IngredientUnitEnum = z.enum(["g", "kg", "oz", "lb", "ml", "l", "cup", "tbsp", "tsp", "pcs", "fl_oz"]);

export const AddMealEntryRequest = registry.register(
  "AddMealEntryRequest",
  z.object({
    meal_id: z.string().cuid(),
    meal_type: MealTypeEnum,
    portion_multiplier: z.number().positive().max(10).default(1.0).openapi({ example: 1.5 }),
  }).openapi("AddMealEntryRequest"),
);

export const UpdateMealEntryRequest = registry.register(
  "UpdateMealEntryRequest",
  z.object({
    meal_type: MealTypeEnum.optional(),
    portion_multiplier: z.number().positive().max(10).optional().openapi({ example: 2 }),
  }).openapi("UpdateMealEntryRequest"),
);

export const AddIngredientEntryRequest = registry.register(
  "AddIngredientEntryRequest",
  z.object({
    ingredient_id: z.string().cuid(),
    type: MealTypeEnum,
    quantity: z.number().positive().max(10000).openapi({ example: 150 }),
    unit: IngredientUnitEnum,
  }).openapi("AddIngredientEntryRequest"),
);

export const UpdateIngredientEntryRequest = registry.register(
  "UpdateIngredientEntryRequest",
  z.object({
    type: MealTypeEnum.optional(),
    quantity: z.number().positive().max(10000).optional(),
    unit: IngredientUnitEnum.optional(),
  }).openapi("UpdateIngredientEntryRequest"),
);

export const BodyMeasurementsRequest = registry.register(
  "BodyMeasurementsRequest",
  z.object({
    weight_kg: z.number().positive().openapi({ example: 75.5 }),
    height_cm: z.number().positive().optional().openapi({ example: 175 }),
    waist_cm: z.number().positive().optional().openapi({ example: 85 }),
    recorded_at: z.string().datetime().optional(),
  }).openapi("BodyMeasurementsRequest"),
);

export const WaterRequest = registry.register(
  "WaterRequest",
  z.object({
    water_ml: z.number().positive().openapi({ example: 250 }),
  }).openapi("WaterRequest"),
);

// --- User / Goals / Setup --------------------------------------------------

export const SetupProfileRequest = registry.register(
  "SetupProfileRequest",
  z.object({
    name: z.string().min(1).max(255).openapi({ example: "John Doe" }),
    gender: z.enum(["MALE", "FEMALE"]),
    date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ example: "1995-06-15" }),
    height: z.number().positive().openapi({ example: 175 }),
    weight: z.number().positive().openapi({ example: 75 }),
    waist_cm: z.number().positive().optional().nullable(),
    activity_level: z.enum(["SEDENTARY", "LIGHTLY_ACTIVE", "MODERATELY_ACTIVE", "VERY_ACTIVE", "EXTRA_ACTIVE"]),
    progress_pace: z.enum(["RELAXED", "BALANCED", "AGGRESSIVE"]),
    cooking_skill: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).optional(),
    time_zone: z.string().min(1).max(100).openapi({ example: "Africa/Cairo" }),
    body_type: z.enum(["LEAN", "AVERAGE", "OVERWEIGHT"]).optional().nullable(),
    goal_type: z.enum(["LOSE_WEIGHT", "MAINTAIN", "GAIN_MUSCLE"]),
    dietary_type: z.enum(["MEDITERRANEAN", "BALANCED", "VEGAN", "PESCATARIAN", "KETO"]),
    target_weight: z.number().positive().optional(),
  }).openapi("SetupProfileRequest"),
);

export const UpdateProfileRequest = registry.register(
  "UpdateProfileRequest",
  z.object({
    name: z.string().min(1).max(255).optional(),
    gender: z.enum(["MALE", "FEMALE"]).optional(),
    date_of_birth: z.string().optional(),
    height: z.number().positive().optional(),
    weight: z.number().positive().optional(),
    activity_level: z.enum(["SEDENTARY", "LIGHTLY_ACTIVE", "MODERATELY_ACTIVE", "VERY_ACTIVE", "EXTRA_ACTIVE"]).optional(),
    progress_pace: z.enum(["RELAXED", "BALANCED", "AGGRESSIVE"]).optional(),
    cooking_skill: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).optional(),
    time_zone: z.string().optional(),
  }).openapi("UpdateProfileRequest"),
);

export const UpdateGoalsRequest = registry.register(
  "UpdateGoalsRequest",
  z.object({
    daily_protein_target: z.number().positive().optional(),
    daily_carb_target: z.number().positive().optional(),
    daily_fat_target: z.number().positive().optional(),
    goal_type: z.enum(["LOSE_WEIGHT", "MAINTAIN", "GAIN_MUSCLE"]).nullable().optional(),
    target_weight: z.number().positive().nullable().optional(),
    dietary_type: z.enum(["MEDITERRANEAN", "BALANCED", "VEGAN", "PESCATARIAN", "KETO"]).nullable().optional(),
  }).openapi("UpdateGoalsRequest"),
);

export const UpdateSettingsRequest = registry.register(
  "UpdateSettingsRequest",
  z.object({
    breakfast_reminder: z.boolean().optional(),
    breakfast_time: z.string().optional().openapi({ example: "08:00" }),
    lunch_reminder: z.boolean().optional(),
    lunch_time: z.string().optional().openapi({ example: "13:00" }),
    dinner_reminder: z.boolean().optional(),
    dinner_time: z.string().optional().openapi({ example: "20:00" }),
  }).openapi("UpdateSettingsRequest"),
);

export const WaterSettingsRequest = registry.register(
  "WaterSettingsRequest",
  z.object({
    goal_ml: z.number().positive().optional().openapi({ example: 2000 }),
    cup_size_ml: z.number().positive().optional().openapi({ example: 250 }),
  }).openapi("WaterSettingsRequest"),
);

export const AllergyIdsRequest = registry.register(
  "AllergyIdsRequest",
  z.object({
    allergy_ids: z.array(z.string().cuid()).min(1),
  }).openapi("AllergyIdsRequest"),
);

export const PreferenceIdsRequest = registry.register(
  "PreferenceIdsRequest",
  z.object({
    ingredient_ids: z.array(z.string().cuid()).min(1),
  }).openapi("PreferenceIdsRequest"),
);

// --- Chat -----------------------------------------------------------------

export const CreateSessionRequest = registry.register(
  "CreateSessionRequest",
  z.object({
    title: z.string().optional().openapi({ example: "My Nutrition Chat" }),
  }).openapi("CreateSessionRequest"),
);

export const RenameSessionRequest = registry.register(
  "RenameSessionRequest",
  z.object({
    title: z.string().min(1).openapi({ example: "Updated Chat Title" }),
  }).openapi("RenameSessionRequest"),
);

export const ReportInteractionRequest = registry.register(
  "ReportInteractionRequest",
  z.object({
    reason: z.enum(["WRONG_INFORMATION", "HARMFUL_CONTENT", "NOT_HELPFUL", "IRRELEVANT_RESPONSE", "OTHER"]),
    details: z.string().max(1000).optional(),
  }).openapi("ReportInteractionRequest"),
);

// --- Meal Plans ------------------------------------------------------------

export const CreateMealPlanRequest = registry.register(
  "CreateMealPlanRequest",
  z.object({
    description: z.string().max(500).optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ example: "2025-01-01" }),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ example: "2025-01-07" }),
  }).openapi("CreateMealPlanRequest"),
);

export const UpdateMealPlanRequest = registry.register(
  "UpdateMealPlanRequest",
  z.object({
    description: z.string().max(500).optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().openapi({ example: "2025-01-01" }),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().openapi({ example: "2025-01-14" }),
  }).openapi("UpdateMealPlanRequest"),
);

export const AddMealToPlanRequest = registry.register(
  "AddMealToPlanRequest",
  z.object({
    meal_id: z.string().cuid().openapi({ example: "clxxxxx" }),
    planned_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ example: "2025-01-03" }),
    meal_type: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
  }).openapi("AddMealToPlanRequest"),
);

export const UpdatePlanMealRequest = registry.register(
  "UpdatePlanMealRequest",
  z.object({
    planned_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().openapi({ example: "2025-01-04" }),
    meal_type: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]).optional(),
  }).openapi("UpdatePlanMealRequest"),
);

// --- Devices --------------------------------------------------------------

export const DeviceTokenRequest = registry.register(
  "DeviceTokenRequest",
  z.object({
    token: z.string().min(1).openapi({ example: "fcm-device-token-here" }),
    platform: z.enum(["android", "ios"]).optional(),
  }).openapi("DeviceTokenRequest"),
);
