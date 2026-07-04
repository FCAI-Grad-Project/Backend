import { get_amqp_channel } from "../lib/rabbitmq";
import logger from "../utils/logger";
import type { PrismaDetectionRepository } from "../repositories/prisma/PrismaDetectionRepository";
import type { DetectionService } from "../api/detection/detection.service";


const OUTPUT_QUEUE = "food_detection.results"; // ML succeeded
const FAILED_QUEUE = "food_detection.failed";  // ML errored

interface DetectionResult {
  detection_id: string;
  ml_response: unknown;
}

interface DetectionFailed {
  detection_id: string;
  error_msg?: string;
}

export async function handleDetectionResult(
  service: DetectionService,
  result: DetectionResult,
): Promise<boolean> {
  const outcome = await service.process_ml_result(result.detection_id, result.ml_response);
  if (outcome.status === "invalid_response") {
    logger.warn(
      { detection_id: result.detection_id, error: outcome.error },
      "ML response failed validation — detection marked failed",
    );
  }
  return outcome.status !== "not_found";
}

export async function handleDetectionFailed(
  repo: PrismaDetectionRepository,
  detection_id: string,
  error_msg?: string,
): Promise<boolean> {
  const record = await repo.update_result({
    id: detection_id,
    status: "failed",
    error_msg: error_msg ?? "ML worker failed without a message",
  });
  if (record) {
    logger.warn({ detection_id }, "Food detection worker failed — record marked as failed");
  }
  return record !== null;
}

export async function startFoodDetectionConsumer(
  repo: PrismaDetectionRepository,
  service: DetectionService,
): Promise<void> {
  const ch = await get_amqp_channel();

  await Promise.all([
    ch.assertQueue(OUTPUT_QUEUE, { durable: true }),
    ch.assertQueue(FAILED_QUEUE, { durable: true }),
  ]);

ch.prefetch(1);

  ch.consume(OUTPUT_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const result: DetectionResult = JSON.parse(msg.content.toString());
      if (!result.detection_id) throw new Error("Missing detection_id in result");
      const found = await handleDetectionResult(service, result);
      if (!found) {
        logger.warn({ detection_id: result.detection_id }, "Food detection record not found — stale or mismatched message, discarding");
      } else {
        logger.info({ detection_id: result.detection_id }, "Food detection result processed");
      }
      ch.ack(msg, false);
    } catch (err) {
      logger.error({ err }, "Failed to process food detection result");
      ch.nack(msg, false, false);
    }
  });

  ch.consume(FAILED_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const payload: DetectionFailed = JSON.parse(msg.content.toString());
      if (!payload.detection_id) throw new Error("Missing detection_id in failure message");
      const found = await handleDetectionFailed(repo, payload.detection_id, payload.error_msg);
      if (!found) {
        logger.warn({ detection_id: payload.detection_id }, "Food detection record not found — stale or mismatched failure message, discarding");
      }
      ch.ack(msg);
    } catch (err) {
      logger.error({ err }, "Failed to process food detection failure message");
      ch.nack(msg, false, false);
    }
  });

  logger.info("Food detection consumer started");
}
