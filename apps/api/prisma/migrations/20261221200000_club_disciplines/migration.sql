-- Disciplines pratiquées par un club (association).
ALTER TABLE "Club" ADD COLUMN "disciplines" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
