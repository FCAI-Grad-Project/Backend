import { get_amqp_channel } from "../lib/rabbitmq";
import logger from "../utils/logger";
import type { PrismaMealApprovalRepository } from "../repositories/prisma/PrismaMealApprovalRepository";

const INPUT_QUEUE = "meal.public_approval.input";
const OUTPUT_QUEUE = "meal.public_approval.output";
const RETRY_QUEUE = "meal.public_approval.retry";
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

export async function handleApprovalResult(
  repo: PrismaMealApprovalRepository,
  result: ApprovalResult,
): Promise<void> {
  const { meal_id, approved, failed_stage, checks, llm, details } = result;

  const pendingAutoRequest = await repo.findPendingAutoRequest(meal_id);
  if (!pendingAutoRequest) {
    logger.info(
      { meal_id },
      "No PENDING_AUTO request found — admin may have already acted, skipping worker result",
    );
    return;
  }

  await repo.processApprovalResult({
    request_id: pendingAutoRequest.id,
    meal_id,
    approved,
    failed_stage,
    checks,
    llm,
    details,
  });
}

export async function handleApprovalFailed(
  repo: PrismaMealApprovalRepository,
  meal_id: string,
): Promise<void> {
  const pendingAutoRequest = await repo.findPendingAutoRequest(meal_id);
  if (!pendingAutoRequest) {
    logger.info(
      { meal_id },
      "No PENDING_AUTO request on failure — admin may have already acted, skipping",
    );
    return;
  }

  await repo.markRequestPendingAdmin(pendingAutoRequest.id);
  logger.warn(
    { meal_id },
    "Meal moderation worker failed — moved to PENDING_ADMIN for admin review",
  );
}

export async function startMealApprovalConsumer(
  repo: PrismaMealApprovalRepository,
): Promise<void> {
  const ch = await get_amqp_channel();

  await Promise.all([
    ch.assertQueue(INPUT_QUEUE, {
      durable: true,
      arguments: {
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": RETRY_QUEUE,
      },
    }),
    ch.assertQueue(OUTPUT_QUEUE, { durable: true }),
    ch.assertQueue(FAILED_QUEUE, { durable: true }),
  ]);

  ch.prefetch(1);

  ch.consume(OUTPUT_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const result: ApprovalResult = JSON.parse(msg.content.toString());
      if (!result.meal_id) throw new Error("Missing meal_id in result");
      await handleApprovalResult(repo, result);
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
      if (meal_id) await handleApprovalFailed(repo, meal_id);
      ch.ack(msg);
    } catch (err) {
      logger.error({ err }, "Failed to process meal approval failure message");
      ch.nack(msg, false, false);
    }
  });

  logger.info("Meal approval consumer started");
}
