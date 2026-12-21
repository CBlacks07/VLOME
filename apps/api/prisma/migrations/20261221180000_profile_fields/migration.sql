-- Informations demandées à l'inscription.
ALTER TABLE "User" ADD COLUMN "birthDate" TIMESTAMP(3), ADD COLUMN "gender" TEXT, ADD COLUMN "country" TEXT, ADD COLUMN "district" TEXT;
