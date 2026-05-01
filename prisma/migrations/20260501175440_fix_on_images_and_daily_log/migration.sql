/*
  Warnings:

  - You are about to drop the `UserPhoto` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "UserPhoto" DROP CONSTRAINT "UserPhoto_user_id_fkey";

-- AlterTable
ALTER TABLE "DailyLog" ADD COLUMN     "measurement_id" TEXT;

-- AlterTable
ALTER TABLE "DailyLogIngredient" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "DailyLogMeal" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "image_key" TEXT;

-- DropTable
DROP TABLE "UserPhoto";

-- CreateTable
CREATE TABLE "LogImage" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "image_key" TEXT NOT NULL,
    "ai_meal_info" JSONB NOT NULL,
    "nutrition_info" JSONB NOT NULL,
    "matched_meal_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dailyLogId" TEXT,

    CONSTRAINT "LogImage_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "DailyLog" ADD CONSTRAINT "DailyLog_measurement_id_fkey" FOREIGN KEY ("measurement_id") REFERENCES "BodyMeasurement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LogImage" ADD CONSTRAINT "LogImage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LogImage" ADD CONSTRAINT "LogImage_matched_meal_id_fkey" FOREIGN KEY ("matched_meal_id") REFERENCES "Meal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LogImage" ADD CONSTRAINT "LogImage_dailyLogId_fkey" FOREIGN KEY ("dailyLogId") REFERENCES "DailyLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
