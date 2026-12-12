-- AlterTable
ALTER TABLE "Visit" ADD COLUMN     "queuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "tierReasons" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "TokenCounter" (
    "deviceId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "lastIssued" INTEGER NOT NULL,

    CONSTRAINT "TokenCounter_pkey" PRIMARY KEY ("deviceId","date")
);

-- CreateIndex
CREATE INDEX "Visit_patientId_tokenDate_idx" ON "Visit"("patientId", "tokenDate");
