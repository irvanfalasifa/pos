/*
  Warnings:

  - A unique constraint covering the columns `[qrToken]` on the table `RestaurantTable` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "RestaurantTable" ADD COLUMN     "qrActive" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "qrCreatedAt" TIMESTAMP(3),
ADD COLUMN     "qrToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_qrToken_key" ON "RestaurantTable"("qrToken");
