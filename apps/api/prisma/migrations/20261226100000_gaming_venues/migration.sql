-- CreateTable
CREATE TABLE "GamingVenue" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "phone" TEXT,
    "hoursWeekday" TEXT,
    "hoursWeekend" TEXT,
    "hoursHolidays" TEXT,
    "imageUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GamingVenue_pkey" PRIMARY KEY ("id")
);
