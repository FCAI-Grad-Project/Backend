/*
  Warnings:

  - You are about to drop the column `meal_complexity_pref` on the `UserSettings` table. All the data in the column will be lost.
  - Added the required column `progress_pace` to the `UserProfile` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ProgressPace" AS ENUM ('RELAXED', 'BALANCED', 'AGGRESSIVE');

-- CreateEnum
CREATE TYPE "CookingSkill" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');

-- AlterTable
ALTER TABLE "UserGoals" ADD COLUMN     "target_weight" DOUBLE PRECISION,
ALTER COLUMN "goal_type" DROP NOT NULL,
ALTER COLUMN "dietary_type" DROP NOT NULL;

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "cooking_skill" "CookingSkill",
ADD COLUMN     "progress_pace" "ProgressPace" NOT NULL;

-- AlterTable
ALTER TABLE "UserSettings" DROP COLUMN "meal_complexity_pref";
