import type { IngredientCategory, ShopBuyRule } from "@/generated/prisma/client";
import { normalizeUnitLabel } from "@/lib/ingredients/unitSynonyms";

// Pure logic behind a recipe's shop version — no database access, so the
// convert screen (client) and the save action (server) apply the same rules.

export interface ParsedProductUrl {
  sku: string;
  url: string;
  /** Best guess from the URL's slug, for the user to correct. */
  name: string;
}

/** Reads an Ocado product link ("/products/rummo-gnocchi-di-patate-no-117/624269011", or the older "/products/<slug>-<sku>"). Returns null for anything else, including search pages. */
export function parseOcadoProductUrl(input: string): ParsedProductUrl | null {
  const trimmed = input.trim();
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.hostname !== "www.ocado.com" && parsed.hostname !== "ocado.com") return null;

  const match = /^\/products\/([a-z0-9-]+)[/-](\d{5,})\/?$/i.exec(parsed.pathname);
  if (!match) return null;
  const [, slug, sku] = match;
  return {
    sku,
    // Rebuilt rather than kept, so tracking parameters are never stored.
    url: `https://www.ocado.com/products/${slug}/${sku}`,
    name: slug
      .split("-")
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" "),
  };
}

export function ocadoSearchUrl(ingredientName: string): string {
  return `https://www.ocado.com/search?${new URLSearchParams({ q: ingredientName })}`;
}

export function formatAmount(quantity: number, unit: string | null): string {
  const rounded = String(Math.round(quantity * 100) / 100);
  return unit ? `${rounded} ${unit}` : rounded;
}

const UNCOUNTED_UNITS = new Set(["g", "kg", "ml", "l", "oz", "tbsp", "tsp"]);

/** "2 cubes of", "350 g of" — how much of a substitute to use, as read aloud from the recipe page. */
export function describeUse(quantity: number, packUnit: string): string {
  const unit = packUnit.trim();
  const plural = quantity > 1 && !UNCOUNTED_UNITS.has(unit.toLowerCase()) && !/s$/i.test(unit);
  return `${formatAmount(quantity, plural ? `${unit}s` : unit)} of`;
}

export interface Amount {
  quantity: number | null;
  unit: string | null;
}

export interface RecipeRequirement {
  ingredientId: string;
  name: string;
  category: IngredientCategory;
  /** Summed per unit — one entry unless the recipe lists the ingredient in two different units. */
  amounts: Amount[];
}

/** One requirement per ingredient, in recipe order. A recipe can list the same ingredient twice (once for the sauce, once to serve), but it's still one product to buy. */
export function groupRequirements(
  rows: { ingredientId: string; name: string; category: IngredientCategory; quantity: number | null; unit: string | null }[],
): RecipeRequirement[] {
  const byId = new Map<string, RecipeRequirement>();
  for (const row of rows) {
    let requirement = byId.get(row.ingredientId);
    if (!requirement) {
      requirement = { ingredientId: row.ingredientId, name: row.name, category: row.category, amounts: [] };
      byId.set(row.ingredientId, requirement);
    }
    const unit = normalizeUnitLabel(row.unit);
    const same = requirement.amounts.find((a) => a.unit === unit);
    if (!same) requirement.amounts.push({ quantity: row.quantity, unit });
    else if (row.quantity != null) same.quantity = (same.quantity ?? 0) + row.quantity;
  }
  return [...byId.values()];
}

/** "350 g", or "to taste" when the recipe gives no quantity. Stored on each saved line and compared later to spot a recipe that has changed since. */
export function describeRequirement(amounts: Amount[]): string {
  const parts = amounts.filter((a) => a.quantity != null).map((a) => formatAmount(a.quantity!, a.unit));
  return parts.length > 0 ? parts.sort().join(" + ") : "to taste";
}

// Some scraped recipes carry a weight with its unit missing ("350 gnocchi").
// Nobody lists ten or more of something loose, so a bare number this big is
// read as grams or millilitres.
const BARE_WEIGHT_MIN = 10;

/** The amount used, in the product's own pack unit, when the recipe already states it that way — otherwise null, and the user has to say. */
export function suggestUseQuantity(amounts: Amount[], packUnit: string): number | null {
  const unit = normalizeUnitLabel(packUnit.trim().toLowerCase());
  const [only] = amounts;
  if (amounts.length !== 1 || only.quantity == null) return null;
  if (only.unit == null) {
    return (unit === "g" || unit === "ml") && only.quantity >= BARE_WEIGHT_MIN ? only.quantity : null;
  }
  return only.unit.toLowerCase() === unit ? only.quantity : null;
}

/** Scales what another recipe used to this one: 1 cube for 1 paste there is 2 cubes for 2 here. Only when both recipes measure the ingredient the same way. */
export function scaleFromPrevious(previousUse: number | null, previous: Amount[], current: Amount[]): number | null {
  if (previousUse == null || previous.length !== 1 || current.length !== 1) return null;
  const [before] = previous;
  const [now] = current;
  if (!before.quantity || now.quantity == null || before.unit !== now.unit) return null;
  return Math.round(((previousUse * now.quantity) / before.quantity) * 100) / 100;
}

const CUPBOARD_CATEGORIES: IngredientCategory[] = ["PANTRY", "HERB_SPICE", "SAUCE_CONDIMENT"];

export function defaultBuyRule(name: string, category: IngredientCategory): ShopBuyRule {
  if (/^(boiling |cold |hot |warm )?water\b/i.test(name)) return "NEVER";
  return CUPBOARD_CATEGORIES.includes(category) ? "CHECK" : "ALWAYS";
}

export interface ShopLineInput {
  ingredientId: string;
  buyRule: ShopBuyRule;
  isSubstitute: boolean;
  useQuantity: number | null;
  /** Null until a product is chosen. */
  product: { url: string; name: string; packQuantity: number | null; packUnit: string } | null;
}

/** What still has to be filled in before a line can go on an order, or null when it's complete. */
export function lineProblem(line: ShopLineInput): string | null {
  if (line.buyRule === "NEVER") return null;
  if (!line.product?.url.trim()) return "Choose a product";
  if (!parseOcadoProductUrl(line.product.url)) return "That isn't an Ocado product link";
  if (!line.product.name.trim()) return "Name the product";
  if (!isPositive(line.product.packQuantity) || !line.product.packUnit.trim()) return "Enter the pack size";
  if (!isPositive(line.useQuantity)) return "Enter how much the recipe uses";
  return null;
}

export function isPositive(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/** Whether the recipe's ingredients have moved on since the version was saved: one added, removed, or needing a different amount. */
export function isVersionStale(
  requirements: RecipeRequirement[],
  lines: { ingredientId: string; recipeAmount: string }[],
): boolean {
  if (requirements.length !== lines.length) return true;
  const saved = new Map(lines.map((l) => [l.ingredientId, l.recipeAmount]));
  return requirements.some((r) => saved.get(r.ingredientId) !== describeRequirement(r.amounts));
}
