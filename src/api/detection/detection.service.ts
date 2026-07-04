import type { food_detection, DetectionWithItems, FoodDetectionItemInput } from "../../repositories/interfaces/IDetectionRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type { DetectionPublisher } from "../../queues";
import { LOG_BUCKET } from "../../lib/s3";
import { buildMeta } from "../../utils/paginate";
import { MlDetectionResponseSchema } from "../../models/DTOs/detection.types";
import logger from "../../utils/logger";

export type ProcessMlResultOutcome =
  | { status: "resolved"; detection: DetectionWithItems }
  | { status: "invalid_response"; error: string }
  | { status: "not_found" };

export class DetectionService {
  constructor(
    private repo: food_detection,
    private storage: IStorageService,
    private publish: DetectionPublisher,
  ) {}

  async submit(user_id: string, file: Express.Multer.File) {
    // 1. upload image to storage


   const key = await this.storage.upload(user_id, file.buffer, file.mimetype, LOG_BUCKET)
    // 2. create detection record (status: pending)

    const record = await this.repo.create(user_id, key)
    // 3. publish to queue
    await this.publish({
      detection_id : record.id,
      user_id : record.user_id,
      image_key : record.image_key,
      bucket : LOG_BUCKET
    })
    // 4. return detection record
    return record
  }

  async get_result(user_id: string, detection_id: string) {
    // get detection by id scoped to user
    return this.repo.get_by_id(detection_id, user_id)

  }

  async get_history(user_id: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const [detections, total] = await this.repo.find_by_user(user_id, skip, limit);
    return {
      detections,
      meta: buildMeta(page, limit, total),
    };
  }

  /**
   * Validates the raw ML worker payload, resolves each detected item's
   * fixed-vocabulary name to a catalog Ingredient/Meal via
   * FoodDetectionKeyMapping, and persists the resolved items. Called from
   * the food_detection.results queue consumer.
   */
  async process_ml_result(detection_id: string, raw_ml_response: unknown): Promise<ProcessMlResultOutcome> {
    const parsed = MlDetectionResponseSchema.safeParse(raw_ml_response);
    if (!parsed.success) {
      const error = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      logger.error({ detection_id, error }, "Invalid ML response shape — marking detection failed");
      await this.repo.update_result({
        id: detection_id,
        status: "failed",
        error_msg: `Invalid ML response: ${error}`,
      });
      return { status: "invalid_response", error };
    }

    const uniqueNames = [...new Set(parsed.data.items.map((item) => item.name))];
    const mappings = await this.repo.find_key_mappings(uniqueNames);
    const mappingByKey = new Map(mappings.map((m) => [m.ml_key, m]));

    const items: FoodDetectionItemInput[] = parsed.data.items.map((item) => {
      const mapping = mappingByKey.get(item.name);
      return {
        raw_name: item.name,
        confidence: item.confidence,
        mode: item.mode,
        amount: item.amount,
        unit: item.unit,
        calories: item.calories,
        grams: item.grams,
        protein_g: item.protein_g,
        fat_g: item.fat_g,
        carbs_g: item.carbs_g,
        area_pct: item.area_pct,
        count: item.count,
        estimation_method: item.estimation_method,
        ingredient_id: mapping?.ingredient_id ?? null,
        meal_id: mapping?.meal_id ?? null,
      };
    });

    const detection = await this.repo.save_resolved_result({
      id: detection_id,
      ml_response: raw_ml_response as any,
      items,
    });

    return detection ? { status: "resolved", detection } : { status: "not_found" };
  }
}
