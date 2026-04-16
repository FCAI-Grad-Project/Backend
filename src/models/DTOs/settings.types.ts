// ─────────────────────────────────────────────
// SETTINGS DTOs
// ─────────────────────────────────────────────

// ── Settings Response Shape ───────────────────

export interface SettingsResponse {
  breakfast_reminder: boolean;
  launch_reminder: boolean;
  dinner_reminder: boolean;
}

// ── Get Settings (GET /users/me/settings) ─────

export type GetSettingsResponse = SettingsResponse;

// ── Update Settings (PATCH /users/me/settings) ─

export interface UpdateSettingsRequest {
  breakfast_reminder?: boolean;
  launch_reminder?: boolean;
  dinner_reminder?: boolean;
}

export type UpdateSettingsResponse = {
  settings: SettingsResponse;
};
