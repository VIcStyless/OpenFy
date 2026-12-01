-- CreateTable
CREATE TABLE "ExternalTrack" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "thumbnailUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalTrack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExternalTrack_userId_createdAt_idx" ON "ExternalTrack"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalTrack_userId_provider_externalId_key" ON "ExternalTrack"("userId", "provider", "externalId");

-- AddForeignKey
ALTER TABLE "ExternalTrack" ADD CONSTRAINT "ExternalTrack_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

