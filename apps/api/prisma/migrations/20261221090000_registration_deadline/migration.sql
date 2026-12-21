-- Date limite des inscriptions, par tournoi et par événement (la plus proche l'emporte).
ALTER TABLE "Tournament" ADD COLUMN "registrationDeadline" TIMESTAMP(3);
ALTER TABLE "Event" ADD COLUMN "registrationDeadline" TIMESTAMP(3);
