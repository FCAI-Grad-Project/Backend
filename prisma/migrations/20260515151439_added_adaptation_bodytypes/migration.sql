/*
  Warnings:

  - The values [OMNIVORE,VEGETARIAN,PALEO] on the enum `DietaryType` will be removed. If these variants are still used in the database, this will fail.

*/
-- CreateEnum
CREATE TYPE "BodyType" AS ENUM ('LEAN', 'AVERAGE', 'OVERWEIGHT');

-- AlterEnum
BEGIN;
CREATE TYPE "DietaryType_new" AS ENUM ('MEDITERRANEAN', 'BALANCED', 'VEGAN', 'PESCATARIAN', 'KETO');
ALTER TABLE "UserGoals" ALTER COLUMN "dietary_type" TYPE "DietaryType_new" USING ("dietary_type"::text::"DietaryType_new");
ALTER TYPE "DietaryType" RENAME TO "DietaryType_old";
ALTER TYPE "DietaryType_new" RENAME TO "DietaryType";
DROP TYPE "public"."DietaryType_old";
COMMIT;

-- AlterTable
ALTER TABLE "DailyLog" ADD COLUMN     "current_weight" DOUBLE PRECISION,
ADD COLUMN     "water_ml" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "UserGoals" ADD COLUMN     "adaptation_confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "adaptation_offset" DOUBLE PRECISION,
ADD COLUMN     "last_adapted_at" TIMESTAMP(3),
ADD COLUMN     "plateau_detected_at" TIMESTAMP(3),
ADD COLUMN     "tdee_estimate" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "body_type" "BodyType";
