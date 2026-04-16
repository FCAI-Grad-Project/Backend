import type { Severity } from "./shared.types";

// ─────────────────────────────────────────────
// ALLERGIES DTOs
// ─────────────────────────────────────────────

// ── Allergy Response Shape ────────────────────

export interface AllergyResponse {
  id: string;
  name: string;
  severity: Severity;
}

// ── List Allergies (GET /users/me/allergies) ──

export type ListAllergiesResponse = {
  allergies: AllergyResponse[];
};

// ── Add Allergy (POST /users/me/allergies) ────

export interface AddAllergyRequest {
  allergy_id: string;
  severity?: Severity; // defaults to "MEDIUM"
}

export type AddAllergyResponse = {
  allergy: AllergyResponse;
};

// ── Remove Allergy (DELETE /users/me/allergies/:allergy_id)

export type RemoveAllergyResponse = {
  message: string;
};
