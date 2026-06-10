import type { PrismaClient, MealPublicRequestStatus } from "@prisma/client";

export class PrismaMealApprovalRepository {
  constructor(private db: PrismaClient) {}

  findPendingAutoRequest(meal_id: string) {
    return this.db.mealPublicRequest.findFirst({
      where: { meal_id, status: "PENDING_AUTO" as MealPublicRequestStatus },
      orderBy: { requested_at: "desc" },
    });
  }

  async processApprovalResult(params: {
    request_id: string;
    meal_id: string;
    approved: boolean;
    failed_stage?: string;
    checks?: unknown;
    llm?: unknown;
    details?: unknown;
  }): Promise<void> {
    await this.db.$transaction([
      ...(params.approved
        ? [
            this.db.mealVisibility.upsert({
              where: { meal_id: params.meal_id },
              create: {
                meal_id: params.meal_id,
                is_public: true,
                is_approved: true,
              },
              update: { is_public: true, is_approved: true },
            }),
          ]
        : []),
      this.db.mealPublicRequest.update({
        where: { id: params.request_id },
        data: {
          status: (params.approved
            ? "AUTO_APPROVED"
            : "PENDING_ADMIN") as MealPublicRequestStatus,
        },
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (this.db as any).mealModerationResult.upsert({
        where: { meal_id: params.meal_id },
        create: {
          meal_id: params.meal_id,
          approved: params.approved,
          failed_stage: params.failed_stage,
          checks: params.checks,
          llm: params.llm,
          details: params.details,
        },
        update: {
          approved: params.approved,
          failed_stage: params.failed_stage,
          checks: params.checks,
          llm: params.llm,
          details: params.details,
        },
      }),
    ]);
  }

  async markRequestPendingAdmin(request_id: string): Promise<void> {
    await this.db.mealPublicRequest.update({
      where: { id: request_id },
      data: { status: "PENDING_ADMIN" as MealPublicRequestStatus },
    });
  }
}
