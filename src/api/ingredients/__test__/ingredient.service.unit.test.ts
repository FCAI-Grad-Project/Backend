import { describe, it, expect, mock } from "bun:test";
import { IngredientService } from "../ingredient.service";
import type { IIngredientRepository } from "../../../repositories/interfaces/IIngredientRepository";
import type { IStorageService } from "../../../interfaces/IStorageService";
import type { IngredientPortion } from "@prisma/client";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makePortion(overrides: Partial<IngredientPortion> = {}): IngredientPortion {
  return {
    id: "portion-1",
    ingredient_id: "ing-1",
    unit: "pcs",
    gram_weight: 50,
    ...overrides,
  } as IngredientPortion;
}

function makeMockRepo(): IIngredientRepository {
  return {
    findById: mock(async () => ({ id: "ing-1" }) as any),
    findByBarcode: mock(async () => null),
    findMany: mock(async () => []),
    count: mock(async () => 0),
    create: mock(async () => ({}) as any),
    update: mock(async () => ({}) as any),
    delete: mock(async () => ({}) as any),
    findAlternatives: mock(async () => []),
    findManyByIds: mock(async () => []),
    createAlternativePairs: mock(async () => undefined),
    deleteAlternativePair: mock(async () => undefined),
    updateImageKey: mock(async () => ({}) as any),
    getUserFavorites: mock(async () => []),
    upsertFavorite: mock(async () => undefined),
    deleteFavorite: mock(async () => undefined),
    getHistory: mock(async () => []),
    countHistory: mock(async () => 0),
    getRecentDistinct: mock(async () => []),
    getOwnerId: mock(async () => null),
    findPortions: mock(async () => []),
    findPortionById: mock(async () => null),
    createPortion: mock(async (_id: string, data: any) => makePortion(data)),
    updatePortion: mock(async (id: string, data: any) => makePortion({ id, ...data })),
    deletePortion: mock(async () => undefined),
  };
}

const mockStorage: IStorageService = {
  addImageURL: mock(async (x: any) => x),
  upload: mock(async () => "key"),
  delete: mock(async () => undefined),
} as any;

function makeService(repoOverrides?: Partial<IIngredientRepository>) {
  const repo = { ...makeMockRepo(), ...repoOverrides };
  return { service: new IngredientService(repo, mockStorage), repo };
}

// ---------------------------------------------
// create_portion
// ---------------------------------------------

describe("IngredientService.create_portion", () => {
  it("creates a portion when the ingredient exists and unit is new", async () => {
    const { service, repo } = makeService();
    const result = await service.create_portion("ing-1", {
      unit: "cup",
      gram_weight: 240,
    });
    expect(result.unit).toBe("cup");
    expect(repo.createPortion).toHaveBeenCalledWith("ing-1", {
      unit: "cup",
      gram_weight: 240,
    });
  });

  it("throws 404 when the ingredient does not exist", async () => {
    const { service } = makeService({ findById: mock(async () => null) });
    await expect(
      service.create_portion("missing", { unit: "cup", gram_weight: 240 }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("throws 409 when the unit already exists for the ingredient", async () => {
    const { service } = makeService({
      findPortions: mock(async () => [makePortion({ unit: "cup" })]),
    });
    await expect(
      service.create_portion("ing-1", { unit: "cup", gram_weight: 240 }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

// ---------------------------------------------
// update_portion
// ---------------------------------------------

describe("IngredientService.update_portion", () => {
  it("updates a portion that belongs to the ingredient", async () => {
    const { service, repo } = makeService({
      findPortionById: mock(async () => makePortion({ id: "p-1", unit: "cup" })),
    });
    await service.update_portion("ing-1", "p-1", { gram_weight: 300 });
    expect(repo.updatePortion).toHaveBeenCalledWith("p-1", { gram_weight: 300 });
  });

  it("throws 404 when the portion belongs to a different ingredient", async () => {
    const { service } = makeService({
      findPortionById: mock(async () =>
        makePortion({ id: "p-1", ingredient_id: "other" }),
      ),
    });
    await expect(
      service.update_portion("ing-1", "p-1", { gram_weight: 300 }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("throws 409 when renaming to a unit that already exists", async () => {
    const { service } = makeService({
      findPortionById: mock(async () => makePortion({ id: "p-1", unit: "cup" })),
      findPortions: mock(async () => [
        makePortion({ id: "p-1", unit: "cup" }),
        makePortion({ id: "p-2", unit: "tbsp" }),
      ]),
    });
    await expect(
      service.update_portion("ing-1", "p-1", { unit: "tbsp" }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

// ---------------------------------------------
// delete_portion
// ---------------------------------------------

describe("IngredientService.delete_portion", () => {
  it("deletes a portion that belongs to the ingredient", async () => {
    const { service, repo } = makeService({
      findPortionById: mock(async () => makePortion({ id: "p-1" })),
    });
    await service.delete_portion("ing-1", "p-1");
    expect(repo.deletePortion).toHaveBeenCalledWith("p-1");
  });

  it("throws 404 when the portion does not exist", async () => {
    const { service } = makeService({
      findPortionById: mock(async () => null),
    });
    await expect(
      service.delete_portion("ing-1", "p-1"),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
