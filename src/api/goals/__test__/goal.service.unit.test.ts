import { describe, it, expect, beforeEach, mock } from "bun:test";
import { GoalType, DietaryType, ActivityLevel, Gender, ProgressPace } from "../../../models/enums";
import type { UserGoals, UserProfile } from "@prisma/client";
import { GoalService } from "../goal.service";
import type { IGoalRepository } from "../../../repositories/interfaces/IGoalRepository";
import type { INotificationService } from "../../../interfaces/INotificationService";
import { deriveGoalCalorieTarget } from "../../../utils/equations";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    user_id: "user-1",
    name: "Test User",
    gender: Gender.MALE,
    date_of_birth: new Date("1999-01-01"),
    height: 170,
    weight: 70,
    waist_cm: null,
    activity_level: ActivityLevel.SEDENTARY,
    progress_pace: ProgressPace.BALANCED,
    cooking_skill: null,
    body_type: null,
    time_zone: "UTC",
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as UserProfile;
}

function makeGoals(overrides: Partial<UserGoals> = {}): UserGoals {
  return {
    user_id: "user-1",
    goal_type: GoalType.LOSE_WEIGHT,
    dietary_type: DietaryType.BALANCED,
    target_weight: null,
    daily_protein_target: 130,
    daily_carb_target: 170,
    daily_fat_target: 57,
    daily_calorie_target: 1650,
    tdee_estimate: 2000,
    water_goal_ml: 2450,
    adaptation_confidence: 0,
    last_adapted_at: null,
    adaptation_offset: null,
    plateau_detected_at: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as UserGoals;
}

function makeMockRepo(): IGoalRepository {
  return {
    profileExists:       mock(async () => false),
    setupProfile:        mock(async () => ({ profile: makeProfile(), goals: makeGoals() })),
    findGoals:           mock(async () => makeGoals()),
    updateGoals:         mock(async () => makeGoals()),
    findProfileAndGoals: mock(async () => ({ profile: makeProfile(), goals: makeGoals() })),
    getRecentLogs:       mock(async () => []),
    findLatestWeight:    mock(async () => null),
  };
}

function makeMockNotifications(): INotificationService {
  return {
    publish_reminder_preferences: mock(async () => {}),
    send_notification:            mock(async () => {}),
  };
}

// Build a valid setupProfile payload
function setupPayload(overrides: Record<string, any> = {}) {
  return {
    name: "Test User",
    gender: "MALE",
    date_of_birth: "1999-06-01",
    height: 170,
    weight: 70,
    activity_level: "SEDENTARY",
    progress_pace: "BALANCED",
    dietary_type: "BALANCED",
    goal_type: "MAINTAIN",
    cooking_skill: "BEGINNER",
    time_zone: "UTC",
    ...overrides,
  };
}

// ---------------------------------------------
// setupProfile
// ---------------------------------------------

describe("GoalService.setupProfile", () => {
  it("throws 409 when profile already exists", async () => {
    const repo = makeMockRepo();
    (repo.profileExists as ReturnType<typeof mock>).mockImplementation(async () => true);
    const service = new GoalService(repo, makeMockNotifications());
    const call = service.setupProfile("user-1", setupPayload() as any);
    await expect(call).rejects.toMatchObject({ statusCode: 409 });
  });

  it("calls repo.setupProfile once on success", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.setupProfile("user-1", setupPayload() as any);
    expect(repo.setupProfile).toHaveBeenCalledTimes(1);
  });

  it("derives LOSE_WEIGHT when target_weight < current weight", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    // target 60 < current 70 → LOSE_WEIGHT
    await service.setupProfile("user-1", setupPayload({ weight: 70, target_weight: 60 }) as any);
    const call = (repo.setupProfile as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(call.goal_type).toBe(GoalType.LOSE_WEIGHT);
  });

  it("derives GAIN_MUSCLE when target_weight > current weight", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    // target 80 > current 70 → GAIN_MUSCLE
    await service.setupProfile("user-1", setupPayload({ weight: 70, target_weight: 80 }) as any);
    const call = (repo.setupProfile as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(call.goal_type).toBe(GoalType.GAIN_MUSCLE);
  });

  it("derives MAINTAIN when target_weight equals current weight", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.setupProfile("user-1", setupPayload({ weight: 70, target_weight: 70 }) as any);
    const call = (repo.setupProfile as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(call.goal_type).toBe(GoalType.MAINTAIN);
  });

  it("uses explicit goal_type when target_weight is absent", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.setupProfile("user-1", setupPayload({ goal_type: "GAIN_MUSCLE" }) as any);
    const call = (repo.setupProfile as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(call.goal_type).toBe(GoalType.GAIN_MUSCLE);
  });

  it("sets water_goal_ml = weight × 35", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.setupProfile("user-1", setupPayload({ weight: 80 }) as any);
    const call = (repo.setupProfile as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(call.water_goal_ml).toBe(80 * 35);
  });

  it("returns profile and goals from repo", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.setupProfile("user-1", setupPayload() as any);
    expect(result).toHaveProperty("profile");
    expect(result).toHaveProperty("goals");
  });

  it("macro calorie total is within 5 kcal of what the macro grams imply", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.setupProfile("user-1", setupPayload() as any);
    const call = (repo.setupProfile as ReturnType<typeof mock>).mock.calls[0]![0];
    // daily_calorie_target is stored as the raw TDEE+adjustment (pre-rounding of individual macros).
    // deriveGoalCalorieTarget uses the rounded macro grams, so a small rounding gap (~1-2 kcal) is expected.
    const derived = deriveGoalCalorieTarget({
      daily_protein_target: call.daily_protein_target,
      daily_carb_target:    call.daily_carb_target,
      daily_fat_target:     call.daily_fat_target,
    });
    expect(Math.abs(call.daily_calorie_target - derived)).toBeLessThan(5);
  });

  it("publishes reminder preferences after a successful setup", async () => {
    const repo = makeMockRepo();
    const notifications = makeMockNotifications();
    const service = new GoalService(repo, notifications);
    await service.setupProfile("user-1", setupPayload() as any);
    expect(notifications.publish_reminder_preferences).toHaveBeenCalledWith("user-1");
  });
});

// ---------------------------------------------
// getGoals
// ---------------------------------------------

describe("GoalService.getGoals", () => {
  it("throws 404 when goals are not found", async () => {
    const repo = makeMockRepo();
    (repo.findGoals as ReturnType<typeof mock>).mockImplementation(async () => null);
    const service = new GoalService(repo, makeMockNotifications());
    await expect(service.getGoals("user-1")).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns goals when found", async () => {
    const repo = makeMockRepo();
    const goals = makeGoals({ daily_calorie_target: 1800 });
    (repo.findGoals as ReturnType<typeof mock>).mockImplementation(async () => goals);
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoals("user-1");
    expect(result.daily_calorie_target).toBe(1800);
  });
});

// ---------------------------------------------
// updateGoals
// ---------------------------------------------

describe("GoalService.updateGoals", () => {
  it("throws 404 when goals are not found", async () => {
    const repo = makeMockRepo();
    (repo.findProfileAndGoals as ReturnType<typeof mock>).mockImplementation(async () => ({
      profile: makeProfile(),
      goals: null,
    }));
    const service = new GoalService(repo, makeMockNotifications());
    await expect(service.updateGoals("user-1", {} as any)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("throws 404 when profile is not found", async () => {
    const repo = makeMockRepo();
    (repo.findProfileAndGoals as ReturnType<typeof mock>).mockImplementation(async () => ({
      profile: null,
      goals: makeGoals(),
    }));
    const service = new GoalService(repo, makeMockNotifications());
    await expect(service.updateGoals("user-1", {} as any)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("recalculates macros when goal_type changes", async () => {
    const repo = makeMockRepo();
    (repo.findProfileAndGoals as ReturnType<typeof mock>).mockImplementation(async () => ({
      profile: makeProfile(),
      goals: makeGoals({ goal_type: GoalType.LOSE_WEIGHT }),
    }));
    const service = new GoalService(repo, makeMockNotifications());
    await service.updateGoals("user-1", { goal_type: "GAIN_MUSCLE" } as any);
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    // Should include macro fields
    expect(updateCall[1]).toHaveProperty("daily_protein_target");
    expect(updateCall[1]).toHaveProperty("daily_calorie_target");
    // start_weight should reset to current profile weight since goal_type changed
    expect(updateCall[1].start_weight).toBe(70);
  });

  it("does not reset start_weight when only dietary_type changes", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.updateGoals("user-1", { dietary_type: "KETO" } as any);
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    expect(updateCall[1]).not.toHaveProperty("start_weight");
  });

  it("recalculates macros when dietary_type changes", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.updateGoals("user-1", { dietary_type: "KETO" } as any);
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    expect(updateCall[1]).toHaveProperty("daily_fat_target");
  });

  it("manual macro override: calorie target = protein×4 + carb×4 + fat×9", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    // No goal/diet change, just override individual macros
    await service.updateGoals("user-1", {
      daily_protein_target: 100,
      daily_carb_target:    150,
      daily_fat_target:     50,
    } as any);
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    // 100×4 + 150×4 + 50×9 = 400+600+450 = 1450
    expect(updateCall[1].daily_calorie_target).toBe(1450);
  });

  it("target_weight overrides explicit goal_type (lower → LOSE_WEIGHT)", async () => {
    const repo = makeMockRepo();
    (repo.findProfileAndGoals as ReturnType<typeof mock>).mockImplementation(async () => ({
      profile: makeProfile({ weight: 70 }),
      goals: makeGoals({ goal_type: GoalType.MAINTAIN }),
    }));
    const service = new GoalService(repo, makeMockNotifications());
    // target_weight=60 < current_weight=70 → should resolve to LOSE_WEIGHT
    await service.updateGoals("user-1", { target_weight: 60 } as any);
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    expect(updateCall[1].goal_type).toBe(GoalType.LOSE_WEIGHT);
    // goal_type implicitly changed (MAINTAIN -> LOSE_WEIGHT) → start_weight resets too
    expect(updateCall[1].start_weight).toBe(70);
  });
});

// ---------------------------------------------
// recalculateGoals
// ---------------------------------------------

describe("GoalService.recalculateGoals", () => {
  it("throws 404 when profile is missing", async () => {
    const repo = makeMockRepo();
    (repo.findProfileAndGoals as ReturnType<typeof mock>).mockImplementation(async () => ({
      profile: null,
      goals: makeGoals(),
    }));
    const service = new GoalService(repo, makeMockNotifications());
    await expect(service.recalculateGoals("user-1")).rejects.toMatchObject({ statusCode: 404 });
  });

  it("throws 404 when goals are missing", async () => {
    const repo = makeMockRepo();
    (repo.findProfileAndGoals as ReturnType<typeof mock>).mockImplementation(async () => ({
      profile: makeProfile(),
      goals: null,
    }));
    const service = new GoalService(repo, makeMockNotifications());
    await expect(service.recalculateGoals("user-1")).rejects.toMatchObject({ statusCode: 404 });
  });

  it("calls updateGoals with all macro fields", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.recalculateGoals("user-1");
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    expect(updateCall[1]).toHaveProperty("daily_protein_target");
    expect(updateCall[1]).toHaveProperty("daily_carb_target");
    expect(updateCall[1]).toHaveProperty("daily_fat_target");
    expect(updateCall[1]).toHaveProperty("daily_calorie_target");
  });

  it("persists a freshly computed tdee_estimate", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.recalculateGoals("user-1");
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    expect(typeof updateCall[1].tdee_estimate).toBe("number");
    expect(updateCall[1].tdee_estimate).toBeGreaterThan(0);
  });

  it("resets adaptation state (offset, last_adapted_at, plateau, confidence)", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.recalculateGoals("user-1");
    const updateCall = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]!;
    expect(updateCall[1].adaptation_offset).toBe(0);
    expect(updateCall[1].adaptation_confidence).toBe(0);
    expect(updateCall[1].last_adapted_at).toBeNull();
    expect(updateCall[1].plateau_detected_at).toBeNull();
  });

  it("calorie target is consistent with macro grams", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    await service.recalculateGoals("user-1");
    const { daily_protein_target, daily_carb_target, daily_fat_target, daily_calorie_target } =
      (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]![1];
    const expected = deriveGoalCalorieTarget({ daily_protein_target, daily_carb_target, daily_fat_target });
    expect(daily_calorie_target).toBeCloseTo(expected, 0);
  });
});

// ---------------------------------------------
// getGoalsStatus
// ---------------------------------------------

describe("GoalService.getGoalsStatus", () => {
  it("throws 404 when goals are not found", async () => {
    const repo = makeMockRepo();
    (repo.findGoals as ReturnType<typeof mock>).mockImplementation(async () => null);
    const service = new GoalService(repo, makeMockNotifications());
    await expect(service.getGoalsStatus("user-1")).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns streak = 0 when no logs", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result.streak_days).toBe(0);
  });

  it("returns streak = 0 when today's log has zero calories", async () => {
    const repo = makeMockRepo();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    (repo.getRecentLogs as ReturnType<typeof mock>).mockImplementation(async () => [
      { date: today, total_calories: 0, measurement_id: "m-1" },
    ]);
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result.streak_days).toBe(0);
  });

  it("returns streak = 0 when today's log has no body measurement", async () => {
    const repo = makeMockRepo();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    (repo.getRecentLogs as ReturnType<typeof mock>).mockImplementation(async () => [
      { date: today, total_calories: 1800, measurement_id: null },
    ]);
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result.streak_days).toBe(0);
  });

  it("counts consecutive days correctly", async () => {
    const repo = makeMockRepo();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const twoDaysAgo = new Date(today);
    twoDaysAgo.setDate(today.getDate() - 2);

    (repo.getRecentLogs as ReturnType<typeof mock>).mockImplementation(async () => [
      { date: today,       total_calories: 1800, measurement_id: "m-1" },
      { date: yesterday,   total_calories: 1900, measurement_id: "m-2" },
      { date: twoDaysAgo,  total_calories: 1700, measurement_id: "m-3" },
    ]);
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result.streak_days).toBe(3);
  });

  it("breaks streak on a gap (missing day)", async () => {
    const repo = makeMockRepo();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const threeDaysAgo = new Date(today);
    threeDaysAgo.setDate(today.getDate() - 3); // day 2 is missing

    (repo.getRecentLogs as ReturnType<typeof mock>).mockImplementation(async () => [
      { date: today,        total_calories: 1800, measurement_id: "m-1" },
      { date: yesterday,    total_calories: 1900, measurement_id: "m-2" },
      { date: threeDaysAgo, total_calories: 1700, measurement_id: "m-3" },
    ]);
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result.streak_days).toBe(2);
  });

  it("includes days_until_next_adaptation in the response", async () => {
    const repo = makeMockRepo();
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result).toHaveProperty("days_until_next_adaptation");
  });

  it("includes adaptation_confidence from goals", async () => {
    const repo = makeMockRepo();
    (repo.findGoals as ReturnType<typeof mock>).mockImplementation(async () =>
      makeGoals({ adaptation_confidence: 55 }),
    );
    const service = new GoalService(repo, makeMockNotifications());
    const result = await service.getGoalsStatus("user-1");
    expect(result.adaptation_confidence).toBe(55);
  });
});
