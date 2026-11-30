-- The system is Arabic only (decided 2026-12-01): stores and garages keep their Arabic name.
ALTER TABLE "Location" DROP COLUMN "nameEn";
