-- Format "Ligue" (championnat en journées limitées + playoffs) et tournois non répertoriés.
ALTER TYPE "TournamentFormat" ADD VALUE IF NOT EXISTS 'LEAGUE';

ALTER TABLE "Tournament"
  ADD COLUMN "leagueRounds" INTEGER,
  ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT false;
