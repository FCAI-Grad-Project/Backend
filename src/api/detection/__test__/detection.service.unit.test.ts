import { describe, it, expect, mock } from "bun:test";
import { DetectionService } from "../detection.service";
import type { food_detection } from "../../../repositories/interfaces/IDetectionRepository";
import type { IStorageService } from "../../../interfaces/IStorageService";
import type { DetectionPublisher } from "../../../queues";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makeMockRepo(): food_detection {
  return {
    create: mock(async () => ({}) as any),
    get_by_id: mock(async () => ({}) as any),
    find_by_user: mock(async () => [[], 0] as any),
    update_result: mock(async () => ({}) as any),
    find_key_mappings: mock(async () => []),
    save_resolved_result: mock(async () => ({ id: "detect-1", items: [] }) as any),
  };
}

const mockStorage: IStorageService = {
  upload: mock(async () => "key"),
  delete: mock(async () => undefined),
  getPresignedUrl: mock(async () => "https://signed.url/image.jpg"),
} as any;

const mockPublisher: DetectionPublisher = mock(async () => undefined) as any;

function makeService(repoOverrides?: Partial<food_detection>) {
  const repo = { ...makeMockRepo(), ...repoOverrides };
  return {
    service: new DetectionService(repo, mockStorage, mockPublisher),
    repo,
  };
}

function makeWeightItem(overrides: Record<string, any> = {}) {
  return {
    name: "koshari",
    confidence: 91.2,
    mode: "weight",
    amount: 320,
    unit: "g",
    cal_per_100g: 125,
    calories: 400,
    grams: 320,
    protein_g: 14.4,
    fat_g: 6.4,
    carbs_g: 83.2,
    area_pct: 45.2,
    count: 1,
    estimation_method: "area",
    ...overrides,
  };
}

function makeCountItem(overrides: Record<string, any> = {}) {
  return {
    name: "egg",
    confidence: 88.0,
    mode: "count",
    amount: 2,
    unit: "egg",
    cal_per_unit: 78,
    calories: 156,
    grams: 100,
    protein_g: 12.6,
    fat_g: 8.8,
    carbs_g: 0.8,
    area_pct: 15.0,
    count: 2,
    estimation_method: "count",
    ...overrides,
  };
}

function makeMlResponse(items: any[]) {
  return {
    items,
    total_calories: items.reduce((s, i) => s + i.calories, 0),
    total_grams: items.reduce((s, i) => s + i.grams, 0),
    total_protein_g: items.reduce((s, i) => s + i.protein_g, 0),
    total_fat_g: items.reduce((s, i) => s + i.fat_g, 0),
    total_carbs_g: items.reduce((s, i) => s + i.carbs_g, 0),
    estimation_quality: "medium",
    requires_portion_confirmation: true,
  };
}

// ---------------------------------------------
// process_ml_result
// ---------------------------------------------

describe("DetectionService.process_ml_result", () => {
  it("resolves a weight-mode item against a matching key mapping", async () => {
    const mapping = { ml_key: "koshari", ingredient_id: null, meal_id: "meal-koshari" };
    const { service, repo } = makeService({
      find_key_mappings: mock(async () => [mapping as any]),
    });

    const raw = makeMlResponse([makeWeightItem()]);
    const outcome = await service.process_ml_result("detect-1", raw);

    expect(outcome.status).toBe("resolved");
    expect(repo.save_resolved_result).toHaveBeenCalledTimes(1);
    const call = (repo.save_resolved_result as any).mock.calls[0][0];
    expect(call.id).toBe("detect-1");
    expect(call.items).toHaveLength(1);
    expect(call.items[0].meal_id).toBe("meal-koshari");
    expect(call.items[0].ingredient_id).toBeNull();
    expect(call.ml_response).toEqual(raw);
  });

  it("resolves a count-mode item against a matching key mapping", async () => {
    const mapping = { ml_key: "egg", ingredient_id: "ingredient-egg", meal_id: null };
    const { service, repo } = makeService({
      find_key_mappings: mock(async () => [mapping as any]),
    });

    const raw = makeMlResponse([makeCountItem()]);
    const outcome = await service.process_ml_result("detect-1", raw);

    expect(outcome.status).toBe("resolved");
    const call = (repo.save_resolved_result as any).mock.calls[0][0];
    expect(call.items[0].ingredient_id).toBe("ingredient-egg");
    expect(call.items[0].meal_id).toBeNull();
  });

  it("leaves ingredient_id and meal_id null when the detected name has no mapping", async () => {
    const { service, repo } = makeService({
      find_key_mappings: mock(async () => []),
    });

    const raw = makeMlResponse([makeWeightItem({ name: "sushi" })]);
    const outcome = await service.process_ml_result("detect-1", raw);

    expect(outcome.status).toBe("resolved");
    const call = (repo.save_resolved_result as any).mock.calls[0][0];
    expect(call.items[0].ingredient_id).toBeNull();
    expect(call.items[0].meal_id).toBeNull();
  });

  it("marks the detection failed and does not resolve items on an invalid payload", async () => {
    const { service, repo } = makeService();

    const outcome = await service.process_ml_result("detect-1", { items: "not-an-array" });

    expect(outcome.status).toBe("invalid_response");
    expect(repo.update_result).toHaveBeenCalledTimes(1);
    const call = (repo.update_result as any).mock.calls[0][0];
    expect(call.status).toBe("failed");
    expect(repo.find_key_mappings).not.toHaveBeenCalled();
    expect(repo.save_resolved_result).not.toHaveBeenCalled();
  });

  it("returns not_found when the detection record no longer exists", async () => {
    const { service } = makeService({
      find_key_mappings: mock(async () => []),
      save_resolved_result: mock(async () => null),
    });

    const raw = makeMlResponse([makeWeightItem()]);
    const outcome = await service.process_ml_result("detect-missing", raw);

    expect(outcome.status).toBe("not_found");
  });
});
