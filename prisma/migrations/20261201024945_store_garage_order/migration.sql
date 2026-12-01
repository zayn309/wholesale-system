-- Each store's garage order, closest first. The system picks garages from it (2026-12-01).
-- CreateTable
CREATE TABLE "StoreGarage" (
    "storeId" INTEGER NOT NULL,
    "garageId" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "StoreGarage_pkey" PRIMARY KEY ("storeId","garageId")
);

-- AddForeignKey
ALTER TABLE "StoreGarage" ADD CONSTRAINT "StoreGarage_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreGarage" ADD CONSTRAINT "StoreGarage_garageId_fkey" FOREIGN KEY ("garageId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

