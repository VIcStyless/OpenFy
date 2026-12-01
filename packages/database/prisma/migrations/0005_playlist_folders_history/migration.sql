-- Playlist folders: a per-owner grouping label.
ALTER TABLE "Playlist" ADD COLUMN     "folder" TEXT;

-- Playlist version history: a snapshot of the entries after each change.
CREATE TABLE "PlaylistRevision" (
    "id" TEXT NOT NULL,
    "playlistId" TEXT NOT NULL,
    "byId" TEXT,
    "summary" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaylistRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlaylistRevision_playlistId_createdAt_idx" ON "PlaylistRevision"("playlistId", "createdAt");

-- AddForeignKey
ALTER TABLE "PlaylistRevision" ADD CONSTRAINT "PlaylistRevision_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "Playlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaylistRevision" ADD CONSTRAINT "PlaylistRevision_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
