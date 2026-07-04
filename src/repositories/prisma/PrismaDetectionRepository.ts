import { Prisma, type PrismaClient, type FoodDetectionStatus } from "@prisma/client";
import type { JsonValue } from "@prisma/client/runtime/client";
import type {
  food_detection,
  DetectionWithItems,
  FoodDetectionItemInput,
} from "../interfaces/IDetectionRepository";

const DETECTION_INCLUDE = {
  items: {
    include: {
      ingredient: {
        select: {
          id: true,
          name: true,
          emoji: true,
          image_key: true,
          calories_per_100g: true,
          protein_per_100g: true,
          fat_per_100g: true,
          carbs_per_100g: true,
        },
      },
      meal: {
        select: {
          id: true,
          name: true,
          image_key: true,
          serving_size: true,
          serving_unit: true,
        },
      },
    },
  },
} satisfies Prisma.FoodDetectionInclude;

export class PrismaDetectionRepository implements food_detection {
  constructor(private db: PrismaClient) {}

  async create(user_id: string, image_key: string) {
    return this.db.foodDetection.create({ data: { user_id, image_key } });
  }

  async get_by_id(id: string, user_id: string): Promise<DetectionWithItems> {
    return this.db.foodDetection.findUniqueOrThrow({
      where: { id, user_id },
      include: DETECTION_INCLUDE,
    });
  }

  async find_by_user(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<[DetectionWithItems[], number]> {
    return this.db.$transaction([
      this.db.foodDetection.findMany({
        where: { user_id },
        orderBy: { created_at: "desc" },
        skip,
        take,
        include: DETECTION_INCLUDE,
      }),
      this.db.foodDetection.count({
        where: { user_id },
      }),
    ]);
  }

  async update_result(data: {
    id: string;
    status: FoodDetectionStatus;
    ml_response?: JsonValue;
    error_msg?: string;
  }) {
    try {
      return await this.db.foodDetection.update({
        where: { id: data.id },
        data: {
          status: data.status,
          ...(data.ml_response !== undefined && { ml_response: data.ml_response as Prisma.InputJsonValue }),
          ...(data.error_msg !== undefined && { error_msg: data.error_msg }),
          ...(data.status !== "pending" && { completed_at: new Date() }),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        return null;
      }
      throw err;
    }
  }

  async find_key_mappings(ml_keys: string[]) {
    if (ml_keys.length === 0) return [];
    return this.db.foodDetectionKeyMapping.findMany({
      where: { ml_key: { in: ml_keys } },
    });
  }

  async save_resolved_result(data: {
    id: string;
    ml_response: JsonValue;
    items: FoodDetectionItemInput[];
  }): Promise<DetectionWithItems | null> {
    try {
      return await this.db.foodDetection.update({
        where: { id: data.id },
        data: {
          status: "completed",
          completed_at: new Date(),
          ml_response: data.ml_response as Prisma.InputJsonValue,
          items: {
            deleteMany: {},
            create: data.items,
          },
        },
        include: DETECTION_INCLUDE,
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        return null;
      }
      throw err;
    }
  }
}
