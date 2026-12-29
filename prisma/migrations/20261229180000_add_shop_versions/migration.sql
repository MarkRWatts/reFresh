-- CreateEnum
CREATE TYPE "Shop" AS ENUM ('OCADO');

-- CreateEnum
CREATE TYPE "ShopBuyRule" AS ENUM ('ALWAYS', 'CHECK', 'NEVER');

-- CreateTable
CREATE TABLE "ShopProduct" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "shop" "Shop" NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "packQuantity" DOUBLE PRECISION NOT NULL,
    "packUnit" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeShopVersion" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "shop" "Shop" NOT NULL,
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecipeShopVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeShopLine" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "productId" TEXT,
    "buyRule" "ShopBuyRule" NOT NULL DEFAULT 'ALWAYS',
    "useQuantity" DOUBLE PRECISION,
    "isSubstitute" BOOLEAN NOT NULL DEFAULT false,
    "recipeAmount" TEXT NOT NULL,

    CONSTRAINT "RecipeShopLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopProduct_householdId_shop_sku_key" ON "ShopProduct"("householdId", "shop", "sku");

-- CreateIndex
CREATE INDEX "RecipeShopVersion_recipeId_idx" ON "RecipeShopVersion"("recipeId");

-- CreateIndex
CREATE INDEX "RecipeShopVersion_householdId_shop_isReady_idx" ON "RecipeShopVersion"("householdId", "shop", "isReady");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeShopVersion_householdId_recipeId_shop_key" ON "RecipeShopVersion"("householdId", "recipeId", "shop");

-- CreateIndex
CREATE INDEX "RecipeShopLine_ingredientId_idx" ON "RecipeShopLine"("ingredientId");

-- CreateIndex
CREATE INDEX "RecipeShopLine_productId_idx" ON "RecipeShopLine"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeShopLine_versionId_ingredientId_key" ON "RecipeShopLine"("versionId", "ingredientId");

-- AddForeignKey
ALTER TABLE "ShopProduct" ADD CONSTRAINT "ShopProduct_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeShopVersion" ADD CONSTRAINT "RecipeShopVersion_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeShopVersion" ADD CONSTRAINT "RecipeShopVersion_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeShopLine" ADD CONSTRAINT "RecipeShopLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "RecipeShopVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeShopLine" ADD CONSTRAINT "RecipeShopLine_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeShopLine" ADD CONSTRAINT "RecipeShopLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ShopProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

