/*
  Warnings:

  - A unique constraint covering the columns `[barcode]` on the table `Ingredient` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Ingredient" ADD COLUMN     "barcode" TEXT,
ADD COLUMN     "brand" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Ingredient_barcode_key" ON "Ingredient"("barcode");
