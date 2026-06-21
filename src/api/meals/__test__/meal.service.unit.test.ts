import { describe, it, expect, mock } from "bun:test";
import { MealService } from "../meal.service";
import type { IMealRepository } from "../../../repositories/interfaces/IMealRepository";
import type { IStorageService } from "../../../interfaces/IStorageService";
import type { IMealApprovalPublisher } from "../../../interfaces/IMealApprovalPublisher";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makeMeal(overrides: Record<string, any> = {}) {
  return {
    id: "meal-1",
    name: "Test Meal",
    created_by: "user-1",
    image_key: null,
    tags: [],
    ingredients: [],
    visibility: { is_public: false, is_approved: false },
    _count: { favorites: 0 },
    ...overrides,
  } as any;
}

function makeMockRepo(): IMealRepository {
  return {
    findById: mock(async () => null),
    findMany: mock(async () => []),
    count: mock(async () => 0),
    findByCreator: mock(async () => []),
    countByCreator: mock(async () => 0),
    searchByIngredients: mock(async () => []),
    findManyByIds: mock(async () => []),
    create: mock(async () => ({}) as any),
    update: mock(async () => ({}) as any),
    delete: mock(async () => undefined),
    updateImageKey: mock(async () => ({}) as any),
    approveMeal: mock(async () => ({}) as any),
    findActivePublicRequest: mock(async () => null),
    createPublicRequest: mock(async () => ({}) as any),
    getMealForApprovalPublish: mock(async () => null),
    getUserFavorites: mock(async () => []),
    addFavorite: mock(async () => ({}) as any),
    removeFavorite: mock(async () => undefined),
    getNote: mock(async () => null),
    upsertNote: mock(async () => ({}) as any),
    deleteNote: mock(async () => undefined),
    getUserHistory: mock(async () => []),
    countUserHistory: mock(async () => 0),
    findTag: mock(async () => null),
    findTags: mock(async () => []),
    countTags: mock(async () => 0),
    createTag: mock(async () => ({}) as any),
    updateTag: mock(async () => ({}) as any),
    deleteTag: mock(async () => undefined),
    findIngredientsByIds: mock(async () => []),
    findUserById: mock(async () => ({ id: "user-1", role: "USER" }) as any),
    getOwnerId: mock(async () => null),
  };
}

const mockStorage: IStorageService = {
  upload: mock(async () => "key"),
  delete: mock(async () => undefined),
  getPresignedUrl: mock(async () => "https://signed.url/image.jpg"),
} as any;

const mockPublisher: IMealApprovalPublisher = mock(
  async () => undefined,
) as any;

function makeService(repoOverrides?: Partial<IMealRepository>) {
  const repo = { ...makeMockRepo(), ...repoOverrides };
  return {
    service: new MealService(repo, mockStorage, mockPublisher),
    repo,
  };
}

// ---------------------------------------------
// get_users_custom_meals
// ---------------------------------------------

describe("MealService.get_users_custom_meals", () => {
  it("returns the user's meals with pagination meta", async () => {
    const meals = [makeMeal({ id: "m1" }), makeMeal({ id: "m2" })];
    const { service, repo } = makeService({
      findByCreator: mock(async () => meals as any),
      countByCreator: mock(async () => 2),
    });

    const result = await service.get_users_custom_meals("user-1", 1, 10);

    expect(result.meals).toHaveLength(2);
    expect(result.meals.map((m: any) => m.id)).toEqual(["m1", "m2"]);
    expect(result.meta).toMatchObject({
      total: 2,
      page: 1,
      limit: 10,
      total_pages: 1,
      has_next: false,
      has_prev: false,
    });
    expect(repo.findByCreator).toHaveBeenCalledWith("user-1", 0, 10);
    expect(repo.countByCreator).toHaveBeenCalledWith("user-1");
  });

  it("computes skip from page and limit", async () => {
    const { service, repo } = makeService({
      countByCreator: mock(async () => 25),
    });

    const result = await service.get_users_custom_meals("user-1", 3, 5);

    // page 3, limit 5 => skip 10
    expect(repo.findByCreator).toHaveBeenCalledWith("user-1", 10, 5);
    expect(result.meta).toMatchObject({
      total: 25,
      page: 3,
      limit: 5,
      total_pages: 5,
      has_next: true,
      has_prev: true,
    });
  });

  it("transforms meals: null image_key yields null image_url, no presign call", async () => {
    const { service } = makeService({
      findByCreator: mock(async () => [makeMeal({ image_key: null })] as any),
      countByCreator: mock(async () => 1),
    });

    const result = await service.get_users_custom_meals("user-1", 1, 10);

    expect(result.meals[0]).toMatchObject({ image_url: null });
    expect(result.meals[0]).not.toHaveProperty("image_key");
  });

  it("resolves a presigned image_url when image_key is present", async () => {
    const { service } = makeService({
      findByCreator: mock(
        async () => [makeMeal({ image_key: "meals/m1.jpg" })] as any,
      ),
      countByCreator: mock(async () => 1),
    });

    const result = await service.get_users_custom_meals("user-1", 1, 10);

    expect(result.meals[0].image_url).toBe("https://signed.url/image.jpg");
  });

  it("throws 404 when the user does not exist", async () => {
    const { service, repo } = makeService({
      findUserById: mock(async () => null),
    });

    await expect(
      service.get_users_custom_meals("missing", 1, 10),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.findByCreator).not.toHaveBeenCalled();
  });

  it("defaults page=1 and limit=10 when omitted", async () => {
    const { service, repo } = makeService({
      countByCreator: mock(async () => 0),
    });

    const result = await service.get_users_custom_meals("user-1");

    expect(repo.findByCreator).toHaveBeenCalledWith("user-1", 0, 10);
    expect(result.meta).toMatchObject({ page: 1, limit: 10 });
  });
});
