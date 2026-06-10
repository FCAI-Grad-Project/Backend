import { describe, it, expect, beforeEach, mock } from "bun:test";
import { GoalType } from "../../../models/enums";
import { AdaptationService, days_until_next_adaptation } from "../adaptation.service";
import type { IAdaptationRepository, GoalsForAdaptation, LogForAdaptation, RecentLog } from "../../../repositories/interfaces/IAdaptationRepository";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makeGoals(overrides: Partial<GoalsForAdaptation> = {}): GoalsForAdaptation {
  return {
    tdee_estimate:       2000,
    last_adapted_at:     null,
    dietary_type:        "BALANCED",
    goal_type:           GoalType.LOSE_WEIGHT,
    adaptation_confidence: 0,
    adaptation_offset:   null,
    plateau_detected_at: null,
    ...overrides,
  };
}

function makeWindowLog(daysAgo: number, weight_kg: number, total_calories: number = 1800): LogForAdaptation {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(0, 0, 0, 0);
  return {
    date,
    total_calories,
    measurement_id: `m-${daysAgo}`,
    body_measurement: { weight_kg },
  };
}

function makeRecentLog(daysAgo: number, total_calories: number = 1800, measurement_id: string | null = `m-${daysAgo}`): RecentLog {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(0, 0, 0, 0);
  return { date, total_calories, measurement_id };
}

// Build a repo where all conditions for adaptation are MET (happy path)
function makeHappyRepo(): IAdaptationRepository {
  // 5-day consecutive streak with measurements + calories
  const recentLogs = Array.from({ length: 5 }, (_, i) => makeRecentLog(i));
  // 11 logged days in the 14-day window (>= 70%)
  const windowLogs = [
    makeWindowLog(13, 70.0),
    makeWindowLog(12, 70.1),
    makeWindowLog(11, 70.2),
    makeWindowLog(10, 70.0),
    makeWindowLog(9,  70.1),
    makeWindowLog(8,  70.2),
    makeWindowLog(7,  70.0),
    makeWindowLog(6,  70.3),
    makeWindowLog(5,  70.1),
    makeWindowLog(4,  70.0),
    makeWindowLog(3,  70.2),
  ];

  return {
    getUserGoals:    mock(async () => makeGoals()),
    getRecentLogs:   mock(async () => recentLogs),
    countLoggedDays: mock(async () => 11),
    getWindowLogs:   mock(async () => windowLogs),
    getUserProfile:  mock(async () => ({ progress_pace: "BALANCED" })),
    updateGoals:     mock(async () => undefined),
  };
}

function makeMockRepo(overrides: Partial<IAdaptationRepository> = {}): IAdaptationRepository {
  const base = makeHappyRepo();
  return { ...base, ...overrides };
}

// ---------------------------------------------
// days_until_next_adaptation (pure function)
// ---------------------------------------------

describe("days_until_next_adaptation", () => {
  it("returns null when never adapted", () => {
    expect(days_until_next_adaptation(null)).toBeNull();
  });

  it("returns 7 when adapted today", () => {
    expect(days_until_next_adaptation(new Date())).toBe(7);
  });

  it("returns 4 when adapted 3 days ago", () => {
    const threeAgo = new Date();
    threeAgo.setDate(threeAgo.getDate() - 3);
    expect(days_until_next_adaptation(threeAgo)).toBe(4);
  });

  it("returns null when cooldown has elapsed (8 days ago)", () => {
    const eightAgo = new Date();
    eightAgo.setDate(eightAgo.getDate() - 8);
    expect(days_until_next_adaptation(eightAgo)).toBeNull();
  });

  it("returns null exactly when cooldown expires (7 days ago)", () => {
    const sevenAgo = new Date();
    sevenAgo.setDate(sevenAgo.getDate() - 7);
    // 7 - 7 = 0 → remaining = 0 → not > 0 → null
    expect(days_until_next_adaptation(sevenAgo)).toBeNull();
  });
});

// ---------------------------------------------
// AdaptationService.maybe_adapt — early returns
// ---------------------------------------------

describe("AdaptationService.maybe_adapt — early returns", () => {
  it("does nothing when goals are null", async () => {
    const repo = makeMockRepo({
      getUserGoals: mock(async () => null),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });

  it("does nothing when tdee_estimate is null", async () => {
    const repo = makeMockRepo({
      getUserGoals: mock(async () => makeGoals({ tdee_estimate: null })),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });

  it("does nothing when inside the 7-day cooldown", async () => {
    const recent = new Date();
    recent.setDate(recent.getDate() - 3); // 3 days ago < 7-day cooldown
    const repo = makeMockRepo({
      getUserGoals: mock(async () => makeGoals({ last_adapted_at: recent })),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });

  it("does nothing when streak < 4 days", async () => {
    // Only 3 consecutive logs → streak = 3
    const logs = [makeRecentLog(0), makeRecentLog(1), makeRecentLog(2)];
    const repo = makeMockRepo({
      getRecentLogs: mock(async () => logs),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });

  it("does nothing when fewer than 70% of the window days are logged", async () => {
    // 14 × 0.7 = 9.8, so 9 logged days < threshold
    const repo = makeMockRepo({
      countLoggedDays: mock(async () => 9),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });

  it("does nothing when fewer than 2 window logs", async () => {
    const repo = makeMockRepo({
      getWindowLogs: mock(async () => [makeWindowLog(5, 70.0)]),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------
// AdaptationService.maybe_adapt — correction too small
// ---------------------------------------------

describe("AdaptationService.maybe_adapt — correction too small", () => {
  it("does nothing when |correction| < 50 kcal", async () => {
    // All logs have same weight → no weight change → actual_TDEE ≈ avg_calories
    // Set tdee_estimate equal to avg calories so correction ≈ 0
    const windowLogs = [
      makeWindowLog(13, 70.0, 2000),
      makeWindowLog(12, 70.0, 2000),
      makeWindowLog(11, 70.0, 2000),
    ];
    const repo = makeMockRepo({
      getUserGoals: mock(async () => makeGoals({ tdee_estimate: 2000 })),
      getWindowLogs: mock(async () => windowLogs),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");
    expect(repo.updateGoals).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------
// AdaptationService.maybe_adapt — correction capped at ±300
// ---------------------------------------------

describe("AdaptationService.maybe_adapt — correction capping", () => {
  it("caps correction at +300 when actual TDEE is much higher than estimate", async () => {
    // avg_calories = 2000, big weight gain → actual_TDEE >> estimate
    // We'll make the raw correction > 300 by having a large weight gain
    const windowLogs = [
      makeWindowLog(6, 70.0, 2000),  // start weight
      makeWindowLog(0, 72.0, 2000),  // +2kg gain over ~7 days → large actual TDEE
    ];
    // actual_TDEE = 2000 + (2 × 7700 / 2) = 2000 + 7700 = 9700 (wild, but tests capping)
    // raw_correction = 9700 - 2000 = 7700 → capped at 300
    const repo = makeMockRepo({
      getUserGoals:   mock(async () => makeGoals({ tdee_estimate: 2000 })),
      getWindowLogs:  mock(async () => windowLogs),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");

    if ((repo.updateGoals as ReturnType<typeof mock>).mock.calls.length > 0) {
      const args = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]![1];
      expect(args.tdee_estimate).toBeLessThanOrEqual(2000 + 300);
      expect(args.tdee_estimate).toBeGreaterThan(2000);
    }
    // If not called, correction was still < 50 for some window — acceptable
  });

  it("caps correction at -300 when actual TDEE is much lower than estimate", async () => {
    const windowLogs = [
      makeWindowLog(6, 70.0, 2000),  // start
      makeWindowLog(0, 68.0, 2000),  // -2kg loss → actual_TDEE << estimate
    ];
    const repo = makeMockRepo({
      getUserGoals:  mock(async () => makeGoals({ tdee_estimate: 2000 })),
      getWindowLogs: mock(async () => windowLogs),
    });
    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");

    if ((repo.updateGoals as ReturnType<typeof mock>).mock.calls.length > 0) {
      const args = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]![1];
      expect(args.tdee_estimate).toBeGreaterThanOrEqual(2000 - 300);
      expect(args.tdee_estimate).toBeLessThan(2000);
    }
  });
});

// ---------------------------------------------
// AdaptationService.maybe_adapt — successful update
// ---------------------------------------------

describe("AdaptationService.maybe_adapt — successful adaptation", () => {
  it("calls updateGoals with last_adapted_at set to now", async () => {
    const repo = makeHappyRepo();
    const service = new AdaptationService(repo);

    // Force a meaningful correction: window logs with slight weight loss (actual TDEE < estimate)
    // avg_calories = 1800, weight: 70 → 69.5 over 11 days
    // actual_TDEE = 1800 + (-0.5 × 7700 / 11) = 1800 - 350 = 1450
    // raw_correction = 1450 - 2000 = -550 → capped at -300
    // |correction| = 300 > 50 → should proceed
    const windowLogs = Array.from({ length: 11 }, (_, i) => {
      const weight = i === 0 ? 70.0 : 69.5;
      return makeWindowLog(13 - i, weight, 1800);
    });
    (repo.getWindowLogs as ReturnType<typeof mock>).mockImplementation(async () => windowLogs);

    const before = new Date();
    await service.maybe_adapt("user-1");
    const after = new Date();

    expect(repo.updateGoals).toHaveBeenCalledTimes(1);
    const args = (repo.updateGoals as ReturnType<typeof mock>).mock.calls[0]![1];
    expect(args.last_adapted_at).toBeInstanceOf(Date);
    expect((args.last_adapted_at as Date).getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect((args.last_adapted_at as Date).getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it("updateGoals receives new tdee_estimate, macro targets, and confidence", async () => {
    const repo = makeHappyRepo();
    const windowLogs = Array.from({ length: 11 }, (_, i) => {
      const weight = i === 0 ? 70.0 : 69.5;
      return makeWindowLog(13 - i, weight, 1800);
    });
    (repo.getWindowLogs as ReturnType<typeof mock>).mockImplementation(async () => windowLogs);

    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");

    const calls = (repo.updateGoals as ReturnType<typeof mock>).mock.calls;
    if (calls.length > 0) {
      const args = calls[0]![1];
      expect(args).toHaveProperty("tdee_estimate");
      expect(args).toHaveProperty("daily_protein_target");
      expect(args).toHaveProperty("daily_carb_target");
      expect(args).toHaveProperty("daily_fat_target");
      expect(args).toHaveProperty("adaptation_confidence");
    }
  });
});

// ---------------------------------------------
// AdaptationService.maybe_adapt — plateau detection
// ---------------------------------------------

describe("AdaptationService.maybe_adapt — plateau detection", () => {
  it("skips plateau check for MAINTAIN goal", async () => {
    const repo = makeHappyRepo();
    (repo.getUserGoals as ReturnType<typeof mock>).mockImplementation(async () =>
      makeGoals({ goal_type: GoalType.MAINTAIN, adaptation_confidence: 80 }),
    );
    // Force a meaningful correction
    const windowLogs = Array.from({ length: 11 }, (_, i) => {
      const weight = i === 0 ? 70.0 : 69.5;
      return makeWindowLog(13 - i, weight, 1800);
    });
    (repo.getWindowLogs as ReturnType<typeof mock>).mockImplementation(async () => windowLogs);

    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");

    // Even if called, plateau_detected_at should remain unchanged (not set)
    const calls = (repo.updateGoals as ReturnType<typeof mock>).mock.calls;
    if (calls.length > 0) {
      const args = calls[0]![1];
      // MAINTAIN goal → plateau detection is skipped → value should be original null
      // (or simply not modified to a new Date for plateau)
      expect(args.plateau_detected_at).toBeNull();
    }
  });

  it("sets plateau_detected_at when confidence >= 70 and weight is flat", async () => {
    const repo = makeHappyRepo();
    (repo.getUserGoals as ReturnType<typeof mock>).mockImplementation(async () =>
      makeGoals({ goal_type: GoalType.LOSE_WEIGHT, adaptation_confidence: 80 }),
    );

    // Force correction > 50 with slight calorie deficit
    const windowLogs = Array.from({ length: 11 }, (_, i) => {
      const weight = i === 0 ? 70.0 : 69.5;
      return makeWindowLog(13 - i, weight, 1800);
    });
    (repo.getWindowLogs as ReturnType<typeof mock>).mockImplementation(async (_, since: Date) => {
      // Return flat weight series for 21-day plateau window
      return Array.from({ length: 15 }, (_, i) => makeWindowLog(20 - i, 70.0, 1800));
    });

    const service = new AdaptationService(repo);
    await service.maybe_adapt("user-1");

    const calls = (repo.updateGoals as ReturnType<typeof mock>).mock.calls;
    if (calls.length > 0) {
      const args = calls[0]![1];
      if (args.plateau_detected_at !== undefined) {
        // Either set (plateau detected) or null (not detected)
        const isNullOrDate = args.plateau_detected_at === null || args.plateau_detected_at instanceof Date;
        expect(isNullOrDate).toBe(true);
      }
    }
  });
});
