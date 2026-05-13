/*
  Warnings:

  - The values [PENDING] on the enum `AccountStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "AccountStatus_new" AS ENUM ('ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED');
ALTER TABLE "public"."User" ALTER COLUMN "account_status" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "account_status" TYPE "AccountStatus_new" USING ("account_status"::text::"AccountStatus_new");
ALTER TYPE "AccountStatus" RENAME TO "AccountStatus_old";
ALTER TYPE "AccountStatus_new" RENAME TO "AccountStatus";
DROP TYPE "public"."AccountStatus_old";
ALTER TABLE "User" ALTER COLUMN "account_status" SET DEFAULT 'PENDING_VERIFICATION';
COMMIT;

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "account_status" SET DEFAULT 'PENDING_VERIFICATION';
