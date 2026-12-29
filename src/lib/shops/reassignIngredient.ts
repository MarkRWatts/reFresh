import { prisma } from "@/lib/db";

/**
 * Moves shop-version lines from an ingredient that's about to be merged away
 * onto the one replacing it. Without this, deleting the merged ingredient
 * would cascade to every product choice made for it. A version that already
 * has a line for the replacement keeps that one, since each ingredient can
 * only appear once per version.
 */
export async function reassignShopLines(fromIngredientId: string, toIngredientId: string): Promise<void> {
  await prisma.recipeShopLine.updateMany({
    where: {
      ingredientId: fromIngredientId,
      version: { lines: { none: { ingredientId: toIngredientId } } },
    },
    data: { ingredientId: toIngredientId },
  });
}
