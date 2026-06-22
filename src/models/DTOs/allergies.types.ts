import { z } from "zod";
import type { Severity } from "./shared.types";

// ---------------------------------------------
// ALLERGIES DTOs
// ---------------------------------------------

// -- Allergy Response Shape --------------------

export interface AllergyResponse {
  
  severity: Severity;
}

// -- List Allergies (GET /users/me/allergies) --

export type ListAllergiesResponse = {
  allergies: AllergyResponse[];
};

// -- Add Allergy (POST /users/me/allergies) ----

export interface AddAllergyRequest {
  allergy_id: string;
  severity?: Severity; // defaults to "MEDIUM"
}

export type AddAllergyResponse = {
  allergy: AllergyResponse;
};

// -- Remove Allergy (DELETE /users/me/allergies/:allergy_id)

export type RemoveAllergyResponse = {
  message: string;
};

// ---------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------

export const addAllergySchema = z.object({
  allergy_id: z.string().min(1),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
});
