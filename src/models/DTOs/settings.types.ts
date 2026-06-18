import { z } from "zod";

// ---------------------------------------------
// SETTINGS DTOs
// ---------------------------------------------

export interface SettingsResponse {
  user_id: string;
  notifications_enabled: boolean;
  meal_reminders_enabled: boolean;
  breakfast_time: string;
  lunch_time: string;
  dinner_time: string;
  water_reminder_enabled: boolean;
  updated_at: Date;
}

export type GetSettingsResponse = SettingsResponse;

export interface UpdateSettingsRequest {
  notifications_enabled?: boolean;
  meal_reminders_enabled?: boolean;
  breakfast_time?: string; // "HH:MM" 24h
  lunch_time?: string;
  dinner_time?: string;
  water_reminder_enabled?: boolean;
}

export type UpdateSettingsResponse = {
  settings: SettingsResponse;
};

// ---------------------------------------------
// WATER SETTINGS DTOs
// ---------------------------------------------

export interface WaterSettingsResponse {
  goal_ml: number;
  cup_size_ml: number;
}

export interface UpdateWaterSettingsRequest {
  goal_ml?: number;
  cup_size_ml?: number;
}

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM 24h format");

export const updateSettingsSchema = z.object({
  notifications_enabled: z.boolean().optional(),
  meal_reminders_enabled: z.boolean().optional(),
  breakfast_time: timeSchema.optional(),
  lunch_time: timeSchema.optional(),
  dinner_time: timeSchema.optional(),
  water_reminder_enabled: z.boolean().optional(),
});

export const updateWaterSettingsSchema = z.object({
  goal_ml: z.number().positive().optional(),
  cup_size_ml: z.number().positive().optional(),
});
