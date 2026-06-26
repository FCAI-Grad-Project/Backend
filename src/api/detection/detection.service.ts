import type { food_detection } from "../../repositories/interfaces/IDetectionRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import type { DetectionPublisher } from "../../queues";
import { LOG_BUCKET } from "../../lib/s3";
import { buildMeta } from "../../utils/paginate";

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
}
