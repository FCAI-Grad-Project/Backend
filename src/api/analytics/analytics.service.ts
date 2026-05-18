import { db } from "../../lib/db";

const r1 = (v: number) => Math.round(v * 10) / 10;
const TOLERANCE = 0.1;

export class AnalyticsService {
  async get_stats(user_id: string, from?: string, to?: string) {
    const end = to ? new Date(to) : new Date();
    end.setHours(23, 59, 59, 999);

    const start = from
      ? new Date(from)
      : (() => {
          const d = new Date(end);
          d.setDate(d.getDate() - 29);
          d.setHours(0, 0, 0, 0);
          return d;
        })();

    const [logs, goals, weights] = await Promise.all([
      db.dailyLog.findMany({
        where: {
          user_id,
          date: { gte: start, lte: end },
          total_calories: { gt: 0 },
        },
        select: {
          date: true,
          total_calories: true,
          total_protein: true,
          total_carbs: true,
          total_fat: true,
          total_fiber: true,
        },
        orderBy: { date: "asc" },
      }),
      db.userGoals.findUnique({
        where: { user_id },
        select: {
          daily_calorie_target: true,
          daily_protein_target: true,
          daily_carb_target: true,
          daily_fat_target: true,
        },
      }),
      db.bodyMeasurement.findMany({
        where: { user_id, recorded_at: { gte: start, lte: end } },
        select: { recorded_at: true, weight_kg: true },
        orderBy: { recorded_at: "asc" },
      }),
    ]);

    const n = logs.length;

    const averages =
      n === 0
        ? null
        : {
            calories: r1(logs.reduce((s, l) => s + l.total_calories, 0) / n),
            protein: r1(logs.reduce((s, l) => s + l.total_protein, 0) / n),
            carbs: r1(logs.reduce((s, l) => s + l.total_carbs, 0) / n),
            fat: r1(logs.reduce((s, l) => s + l.total_fat, 0) / n),
            fiber: r1(logs.reduce((s, l) => s + (l.total_fiber ?? 0), 0) / n),
          };

    const within =
      (actual: number, target: number) =>
        target > 0 && Math.abs(actual - target) / target <= TOLERANCE;

    const goal_adherence =
      goals && n > 0
        ? {
            calories_pct: goals.daily_calorie_target
              ? r1(
                  (logs.filter((l) =>
                    within(l.total_calories, goals.daily_calorie_target!),
                  ).length /
                    n) *
                    100,
                )
              : null,
            protein_pct: r1(
              (logs.filter((l) =>
                within(l.total_protein, goals.daily_protein_target),
              ).length /
                n) *
                100,
            ),
            carbs_pct: r1(
              (logs.filter((l) =>
                within(l.total_carbs, goals.daily_carb_target),
              ).length /
                n) *
                100,
            ),
            fat_pct: r1(
              (logs.filter((l) =>
                within(l.total_fat, goals.daily_fat_target),
              ).length /
                n) *
                100,
            ),
          }
        : null;

    const weight_trend =
      weights.length > 0
        ? {
            start_weight: weights[0]!.weight_kg,
            end_weight: weights[weights.length - 1]!.weight_kg,
            change_kg: r1(
              weights[weights.length - 1]!.weight_kg -
                weights[0]!.weight_kg,
            ),
            data_points: weights.map((w) => ({
              date: (w.recorded_at as Date).toISOString().slice(0, 10),
              weight_kg: w.weight_kg,
            })),
          }
        : null;

    const total_days =
      Math.ceil((end.getTime() - start.getTime()) / 86_400_000) + 1;

    const daily_trend = logs.map((l) => ({
      date: (l.date as Date).toISOString().slice(0, 10),
      calories: l.total_calories,
      protein: l.total_protein,
      carbs: l.total_carbs,
      fat: l.total_fat,
    }));

    return {
      period: {
        from: start.toISOString().slice(0, 10),
        to: end.toISOString().slice(0, 10),
        days_tracked: n,
        total_days,
      },
      averages,
      goal_adherence,
      weight_trend,
      daily_trend,
    };
  }
}
