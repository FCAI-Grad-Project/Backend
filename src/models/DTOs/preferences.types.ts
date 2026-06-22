import { z } from "zod";

// ---------------------------------------------
// PREFERENCES DTOs
// ---------------------------------------------

// -- Preference Response Shape -----------------

export interface PreferenceResponse {
  ingredient_id: string;
  name: string;
  is_disliked: boolean;
}

// -- List Preferences (GET /users/me/preferences) 

export type ListPreferencesResponse = {
  preferences: PreferenceResponse[];
};

// -- Add/Update Preference (POST /users/me/preferences)

export interface UpdatePreferenceRequest {
  ingredient_id: string;
  is_disliked: boolean;
}

export type UpdatePreferenceResponse = {
  preference: PreferenceResponse;
};

// -- Remove Preference (DELETE /users/me/preferences/:ingredient_id)

export type RemovePreferenceResponse = {
  message: string;
};

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

export const updatePreferenceSchema = z.object({
  ingredient_id: z.string().min(1),
  is_disliked: z.boolean(),
});
