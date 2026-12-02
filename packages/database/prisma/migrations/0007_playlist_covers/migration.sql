-- Playlist covers uploaded by their owners (null = generated artwork).
ALTER TABLE "Playlist" ADD COLUMN     "coverUrl" TEXT;
