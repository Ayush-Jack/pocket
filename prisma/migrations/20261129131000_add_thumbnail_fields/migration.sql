-- CreateEnum
CREATE TYPE "ThumbnailStatus" AS ENUM ('PENDING', 'READY', 'FAILED', 'MISSING');

-- AlterTable
ALTER TABLE "File"
ADD COLUMN "thumbnailError" TEXT,
ADD COLUMN "thumbnailFileId" TEXT,
ADD COLUMN "thumbnailMimeType" TEXT,
ADD COLUMN "thumbnailStatus" "ThumbnailStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "thumbnailUpdatedAt" TIMESTAMP(3);
