import type { ShopBuyRule } from "@/generated/prisma/client";

// Pure pack arithmetic for the weekly order — no database access.

export interface OrderProduct {
  id: string;
  sku: string;
  name: string;
  url: string;
  packQuantity: number;
  packUnit: string;
}

export interface OrderInput {
  recipeName: string;
  /** Planned servings divided by the recipe's own. */
  multiplier: number;
  lines: { buyRule: ShopBuyRule; useQuantity: number | null; product: OrderProduct | null }[];
}

export interface OrderItem {
  product: OrderProduct;
  /** Total the week's recipes use, in the product's packUnit. */
  needed: number;
  packs: number;
  /** Every recipe using it says to look at home first. */
  checkFirst: boolean;
  recipeNames: string[];
}

/** Whole packs needed. The small allowance stops adding up decimals (0.1 + 0.2) from tipping an exact fit into an extra pack. */
export function packsNeeded(needed: number, packQuantity: number): number {
  return Math.max(1, Math.ceil(needed / packQuantity - 1e-6));
}

/**
 * One item per product across the week. Amounts are added up before rounding
 * to packs, so two recipes using half a pack each need one pack, not two.
 */
export function buildOrder(recipes: OrderInput[]): OrderItem[] {
  const items = new Map<string, OrderItem>();
  for (const recipe of recipes) {
    for (const { buyRule, useQuantity, product } of recipe.lines) {
      if (buyRule === "NEVER" || !product || useQuantity == null) continue;
      let item = items.get(product.id);
      if (!item) {
        item = { product, needed: 0, packs: 0, checkFirst: true, recipeNames: [] };
        items.set(product.id, item);
      }
      item.needed += useQuantity * recipe.multiplier;
      if (buyRule === "ALWAYS") item.checkFirst = false;
      if (!item.recipeNames.includes(recipe.recipeName)) item.recipeNames.push(recipe.recipeName);
    }
  }
  return [...items.values()]
    .map((item) => ({ ...item, packs: packsNeeded(item.needed, item.product.packQuantity) }))
    .sort((a, b) => a.product.name.localeCompare(b.product.name));
}
