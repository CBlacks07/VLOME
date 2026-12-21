-- Nom et prénom (distincts du pseudo) et comptes Google / Discord liés.
ALTER TABLE "User" ADD COLUMN "firstName" TEXT, ADD COLUMN "lastName" TEXT, ADD COLUMN "googleId" TEXT, ADD COLUMN "discordId" TEXT;
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");
CREATE UNIQUE INDEX "User_discordId_key" ON "User"("discordId");
ALTER TABLE "Player" ADD COLUMN "fullName" TEXT;
