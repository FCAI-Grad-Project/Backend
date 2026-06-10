// ---------------------------------------------
// SETTINGS DTOs
// ---------------------------------------------

export interface SettingsResponse {
  breakfast_reminder: boolean;
  breakfast_time: string;
  lunch_reminder: boolean;
  lunch_time: string;
  dinner_reminder: boolean;
  dinner_time: string;
}

export type GetSettingsResponse = SettingsResponse;

export interface UpdateSettingsRequest {
  breakfast_reminder?: boolean;
  breakfast_time?: string; // "HH:MM" 24h
  lunch_reminder?: boolean;
  lunch_time?: string;
  dinner_reminder?: boolean;
  dinner_time?: string;
}

export type UpdateSettingsResponse = {
  settings: SettingsResponse;
};
