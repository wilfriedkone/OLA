-- AlterTable
ALTER TABLE "public"."Announcement" ALTER COLUMN "targetStationIds" SET DEFAULT ARRAY[]::UUID[],
ALTER COLUMN "targetTierRanks" SET DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "public"."Review" ALTER COLUMN "tags" SET DEFAULT ARRAY[]::TEXT[];


-- Les listes déjà enregistrées sans valeur deviennent des listes vides.
UPDATE "public"."Announcement" SET "targetStationIds" = ARRAY[]::UUID[] WHERE "targetStationIds" IS NULL;
UPDATE "public"."Announcement" SET "targetTierRanks" = ARRAY[]::INTEGER[] WHERE "targetTierRanks" IS NULL;
UPDATE "public"."Review" SET "tags" = ARRAY[]::TEXT[] WHERE "tags" IS NULL;
