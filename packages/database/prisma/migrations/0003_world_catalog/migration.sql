-- AlterTable
ALTER TABLE "PlaylistTrack" ADD COLUMN     "worldTrackId" TEXT,
ALTER COLUMN "trackId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "WorldTrack" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "artistId" TEXT,
    "artworkUrl" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "genre" TEXT,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorldTrack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorldPlay" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "worldTrackId" TEXT NOT NULL,
    "playedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "msPlayed" INTEGER NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "skipped" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'unknown',

    CONSTRAINT "WorldPlay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorldFollow" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "avatarUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorldFollow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorldTrack_provider_externalId_key" ON "WorldTrack"("provider", "externalId");

-- CreateIndex
CREATE INDEX "WorldPlay_userId_playedAt_idx" ON "WorldPlay"("userId", "playedAt");

-- CreateIndex
CREATE INDEX "WorldFollow_userId_createdAt_idx" ON "WorldFollow"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorldFollow_userId_provider_artistId_key" ON "WorldFollow"("userId", "provider", "artistId");

-- CreateIndex
CREATE INDEX "PlaylistTrack_worldTrackId_idx" ON "PlaylistTrack"("worldTrackId");

-- AddForeignKey
ALTER TABLE "PlaylistTrack" ADD CONSTRAINT "PlaylistTrack_worldTrackId_fkey" FOREIGN KEY ("worldTrackId") REFERENCES "WorldTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorldPlay" ADD CONSTRAINT "WorldPlay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorldPlay" ADD CONSTRAINT "WorldPlay_worldTrackId_fkey" FOREIGN KEY ("worldTrackId") REFERENCES "WorldTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorldFollow" ADD CONSTRAINT "WorldFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Every playlist entry points at exactly one catalog.
ALTER TABLE "PlaylistTrack" ADD CONSTRAINT "PlaylistTrack_one_source_check" CHECK (("trackId" IS NULL) <> ("worldTrackId" IS NULL));
