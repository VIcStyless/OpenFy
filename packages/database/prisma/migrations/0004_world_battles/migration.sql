-- AlterTable
ALTER TABLE "Battle" ADD COLUMN     "worldTrackAId" TEXT,
ADD COLUMN     "worldTrackBId" TEXT,
ALTER COLUMN "trackAId" DROP NOT NULL,
ALTER COLUMN "trackBId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Battle" ADD CONSTRAINT "Battle_worldTrackAId_fkey" FOREIGN KEY ("worldTrackAId") REFERENCES "WorldTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Battle" ADD CONSTRAINT "Battle_worldTrackBId_fkey" FOREIGN KEY ("worldTrackBId") REFERENCES "WorldTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Each side of a battle points at exactly one catalog.
ALTER TABLE "Battle" ADD CONSTRAINT "Battle_side_a_check" CHECK (("trackAId" IS NULL) <> ("worldTrackAId" IS NULL));
ALTER TABLE "Battle" ADD CONSTRAINT "Battle_side_b_check" CHECK (("trackBId" IS NULL) <> ("worldTrackBId" IS NULL));
