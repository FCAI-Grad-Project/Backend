-- AlterTable
ALTER TABLE "Meal" ADD COLUMN     "is_public_rejected" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_public_requested" BOOLEAN NOT NULL DEFAULT false;
