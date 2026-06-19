import type { FoodDetection, FoodDetectionStatus } from "@prisma/client";
import type { JsonValue } from "@prisma/client/runtime/client";

export interface food_detection {
    create(user_id: string, image_key: string) : Promise<FoodDetection>
    get_by_id(id:string, user_id: string): Promise<FoodDetection>
    find_by_user(user_id: string, skip :number, take: number): Promise<[FoodDetection[], number]>
    update_result(data : {
    id: string,
    status: FoodDetectionStatus,
    ml_response?: JsonValue,
    error_msg?: string}
  ): Promise<FoodDetection | null>;
}