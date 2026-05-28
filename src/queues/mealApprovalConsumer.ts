import { get_amqp_channel } from "../lib/rabbitmq";
import { db } from "../lib/db";
import { MealPublicRequestStatus } from "@prisma/client";
import logger from "../utils/logger";

const INPUT_QUEUE = "meal.public_approval.input";
const OUTPUT_QUEUE = "meal.public_approval.output";
const FAILED_QUEUE = "meal.public_approval.failed";

export interface ApprovalResult {
  meal_id: string;
  approved: boolean;
  failed_stage?: string;
  details?: Record<string, unknown>;
  checks?: {
    prompt_injection: { passed: boolean; matches: string[] };
    text_toxicity: { passed: boolean; max_score: number };
    image_nsfw: { passed: boolean; score: number };
  };
  llm?: {
    approved: boolean;
    confidence: number;
    issues: string[];
    spam_score: number;
    quality_score: number;
    summary: string;
  };
}

// Exported so it can be unit-tested directly without a RabbitMQ connection
export async function handleApprovalResult(
  result: ApprovalResult,
): Promise<void> {
  const { meal_id, approved, failed_stage, checks, llm, details } = result;

  // Only act on requests still in PENDING_AUTO — if admin already decided, skip
  const pendingAutoRequest = await db.mealPublicRequest.findFirst({
    where: { meal_id, status: MealPublicRequestStatus.PENDING_AUTO },
    orderBy: { requested_at: "desc" },
  });

  if (!pendingAutoRequest) {
    logger.info(
      { meal_id },
      "No PENDING_AUTO request found — admin may have already acted, skipping worker result",
    );
    return;
  }

  await db.$transaction([
    // Worker approved → make public; rejected → leave private and hand to admin
    ...(approved
      ? [
          db.mealVisibility.upsert({
            where: { meal_id },
            create: { meal_id, is_public: true, is_approved: true },
            update: { is_public: true, is_approved: true },
          }),
        ]
      : []),
    db.mealPublicRequest.update({
      where: { id: pendingAutoRequest.id },
      data: {
        status: approved
          ? MealPublicRequestStatus.AUTO_APPROVED
          : MealPublicRequestStatus.PENDING_ADMIN,
      },
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).mealModerationResult.upsert({
      where: { meal_id },
      create: { meal_id, approved, failed_stage, checks, llm, details },
      update: { approved, failed_stage, checks, llm, details },
    }),
  ]);
}

// Exported so it can be unit-tested directly
export async function handleApprovalFailed(meal_id: string): Promise<void> {
  const pendingAutoRequest = await db.mealPublicRequest.findFirst({
    where: { meal_id, status: MealPublicRequestStatus.PENDING_AUTO },
    orderBy: { requested_at: "desc" },
  });

  if (!pendingAutoRequest) {
    logger.info(
      { meal_id },
      "No PENDING_AUTO request on failure — admin may have already acted, skipping",
    );
    return;
  }

  await db.mealPublicRequest.update({
    where: { id: pendingAutoRequest.id },
    data: { status: MealPublicRequestStatus.PENDING_ADMIN },
  });

  logger.warn(
    { meal_id },
    "Meal moderation worker failed — moved to PENDING_ADMIN for admin review",
  );
}

export async function startMealApprovalConsumer(): Promise<void> {
  const ch = await get_amqp_channel();

  // Assert all three queues upfront so they exist before any publish
  await Promise.all([
    ch.assertQueue(INPUT_QUEUE, { durable: true }),
    ch.assertQueue(OUTPUT_QUEUE, { durable: true }),
    ch.assertQueue(FAILED_QUEUE, { durable: true }),
  ]);

  ch.prefetch(1);

  ch.consume(OUTPUT_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const result: ApprovalResult = JSON.parse(msg.content.toString());
      if (!result.meal_id) throw new Error("Missing meal_id in result");

      await handleApprovalResult(result);
      logger.info(
        { meal_id: result.meal_id, approved: result.approved },
        "Meal moderation result processed",
      );
      ch.ack(msg);
    } catch (err) {
      logger.error({ err }, "Failed to process meal approval result");
      ch.nack(msg, false, false);
    }
  });

  ch.consume(FAILED_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const payload = JSON.parse(msg.content.toString());
      const meal_id: string = payload.meal_id ?? payload.data?.id;
      if (meal_id) await handleApprovalFailed(meal_id);
      ch.ack(msg);
    } catch (err) {
      logger.error({ err }, "Failed to process meal approval failure message");
      ch.nack(msg, false, false);
    }
  });

  logger.info("Meal approval consumer started");
}
