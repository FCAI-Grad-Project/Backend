import { Prisma, type PrismaClient, type FoodDetection, type FoodDetectionStatus } from "@prisma/client";
import type { JsonValue } from "@prisma/client/runtime/client";
import type { food_detection } from "../interfaces/IDetectionRepository";

export class PrismaDetectionRepository implements food_detection {
  constructor(private db: PrismaClient) {}

  async create(user_id: string, image_key: string): Promise<FoodDetection> {
    return this.db.foodDetection.create({data : {user_id, image_key}})
  }

  async get_by_id(id: string, user_id: string): Promise<FoodDetection> {
    return this.db.foodDetection.findUniqueOrThrow(
        {
            where :  {id, user_id}
        }
    )
  }

  async find_by_user(
    user_id: string,
    skip: number,
    take: number,
  ): Promise<[FoodDetection[], number]> {
    return this.db.$transaction([

            this.db.foodDetection.findMany({
        where : {
            user_id
        },
        orderBy: {created_at : "desc"},
        skip,
        take,
    }),
    this.db.foodDetection.count({
        where: {user_id}
    })

    ])
    
    

  }

  async update_result(data : {
    id: string,
    status: FoodDetectionStatus,
    ml_response?: JsonValue,
    error_msg?: string}
  ): Promise<FoodDetection | null> {
    try {
      return await this.db.foodDetection.update({
          where : {id : data.id},
          data: { status : data.status ,
               ...(data.ml_response !== undefined && { ml_response: data.ml_response as Prisma.InputJsonValue }),
        ...(data.error_msg   !== undefined && { error_msg: data.error_msg }),
        ...(data.status !== "pending"      && { completed_at: new Date() })
               },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        return null;
      }
      throw err;
    }
  }
}
