// ─────────────────────────────────────────────
// SHARED TYPES & ENUMS
// ─────────────────────────────────────────────

export type Gender = "MALE" | "FEMALE";
export type ActivityLevel =
  | "SEDENTARY"
  | "LIGHTLY_ACTIVE"
  | "MODERATELY_ACTIVE"
  | "VERY_ACTIVE"
  | "EXTRA_ACTIVE";
export type ProgressPace = "RELAXED" | "BALANCED" | "AGGRESSIVE";
export type CookingSkill = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
export type Severity = "LOW" | "MEDIUM" | "HIGH";

// Pagination types
export interface PaginationRequest {
  page?: number;
  limit?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}
