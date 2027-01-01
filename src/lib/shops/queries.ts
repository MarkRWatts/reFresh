import { prisma } from "@/lib/db";
import type { ShopBuyRule } from "@/generated/prisma/client";
import {
  defaultBuyRule,
  describeRequirement,
  groupRequirements,
  isVersionStale,
  scaleFromPrevious,
  suggestUseQuantity,
  type RecipeRequirement,
} from "./lines";
import { isSameFood } from "./sameFood";

export interface SavedProduct {
  sku: string;
  name: string;
  url: string;
  packQuantity: number;
  packUnit: string;
}

const PRODUCT_SELECT = { sku: true, name: true, url: true, packQuantity: true, packUnit: true } as const;

export interface RecipeShopVersionView {
  isReady: boolean;
  /** The recipe has changed since these choices were saved. */
  isStale: boolean;
  lines: Map<
    string,
    {
      buyRule: ShopBuyRule;
      useQuantity: number | null;
      isSubstitute: boolean;
      recipeAmount: string;
      product: SavedProduct | null;
    }
  >;
}

/** A household's Ocado version of a recipe, keyed by ingredient id, or null if it hasn't been converted. */
export async function getOcadoVersion(
  recipeId: string,
  householdId: string,
  requirements: RecipeRequirement[],
): Promise<RecipeShopVersionView | null> {
  const version = await prisma.recipeShopVersion.findUnique({
    where: { householdId_recipeId_shop: { householdId, recipeId, shop: "OCADO" } },
    select: {
      isReady: true,
      lines: {
        select: {
          ingredientId: true,
          buyRule: true,
          useQuantity: true,
          isSubstitute: true,
          recipeAmount: true,
          product: { select: PRODUCT_SELECT },
        },
      },
    },
  });
  if (!version) return null;
  return {
    isReady: version.isReady,
    isStale: isVersionStale(requirements, version.lines),
    lines: new Map(version.lines.map(({ ingredientId, ...line }) => [ingredientId, line])),
  };
}

export interface ConvertLine {
  ingredientId: string;
  name: string;
  recipeAmount: string;
  requirement: RecipeRequirement;
  buyRule: ShopBuyRule;
  useQuantity: number | null;
  isSubstitute: boolean;
  product: SavedProduct | null;
  /** Filled in from another recipe rather than saved for this one. */
  isSuggested: boolean;
  /** The recipe asked for something different when this was saved. */
  previousAmount: string | null;
  /** Other products the household buys for this ingredient or one like it, to accept with a tap. */
  suggestions: ProductSuggestion[];
}

export interface ProductSuggestion {
  product: SavedProduct;
  /** The ingredient it was chosen for, which may differ from this line's. */
  chosenFor: string;
  useQuantity: number | null;
  isSubstitute: boolean;
}

const MAX_SUGGESTIONS = 3;

interface EarlierChoice extends Omit<ProductSuggestion, "product"> {
  ingredientId: string;
  buyRule: ShopBuyRule;
  product: SavedProduct | null;
}

/** What the household chose in other recipes for these ingredients or ones like them, newest first, keyed by this recipe's ingredient id. */
async function findEarlierChoices(
  recipeId: string,
  householdId: string,
  requirements: RecipeRequirement[],
): Promise<Map<string, EarlierChoice[]>> {
  if (requirements.length === 0) return new Map();
  // Names only at first: a household's whole history is read here, but just
  // a few of its lines match.
  const all = await prisma.recipeShopLine.findMany({
    where: {
      version: { householdId, shop: "OCADO", recipeId: { not: recipeId } },
      OR: [{ productId: { not: null } }, { buyRule: "NEVER" }],
    },
    orderBy: { version: { updatedAt: "desc" } },
    distinct: ["ingredientId", "productId"],
    select: { id: true, ingredientId: true, ingredient: { select: { canonicalName: true } } },
  });
  const matches = requirements.map((requirement) => ({
    requirement,
    lineIds: all
      .filter(
        (l) => l.ingredientId === requirement.ingredientId || isSameFood(l.ingredient.canonicalName, requirement.name),
      )
      .map((l) => l.id),
  }));

  const details = await prisma.recipeShopLine.findMany({
    where: { id: { in: matches.flatMap((m) => m.lineIds) } },
    select: {
      id: true,
      ingredientId: true,
      buyRule: true,
      useQuantity: true,
      isSubstitute: true,
      product: { select: PRODUCT_SELECT },
      ingredient: { select: { canonicalName: true, category: true } },
      version: {
        select: {
          recipe: { select: { ingredients: { select: { ingredientId: true, quantity: true, unit: true } } } },
        },
      },
    },
  });
  const detailById = new Map(details.map((d) => [d.id, d]));

  return new Map(
    matches.map(({ requirement, lineIds }) => [
      requirement.ingredientId,
      lineIds.flatMap((id) => {
        const line = detailById.get(id);
        if (!line) return [];
        const { canonicalName: name, category } = line.ingredient;
        const [theirs] = groupRequirements(
          line.version.recipe.ingredients
            .filter((i) => i.ingredientId === line.ingredientId)
            .map((i) => ({ ...i, name, category })),
        );
        return [
          {
            ingredientId: line.ingredientId,
            buyRule: line.buyRule,
            product: line.product,
            chosenFor: name,
            useQuantity:
              (line.product && suggestUseQuantity(requirement.amounts, line.product.packUnit)) ??
              scaleFromPrevious(line.useQuantity, theirs?.amounts ?? [], requirement.amounts),
            isSubstitute: line.isSubstitute,
          },
        ];
      }),
    ]),
  );
}

/** Products to offer beside a line, one entry each. The form hides whichever it already has, so switching back stays one tap. */
function toSuggestions(earlier: EarlierChoice[], ingredientId: string): ProductSuggestion[] {
  const bySku = new Map<string, ProductSuggestion>();
  const exactFirst = [...earlier].sort(
    (a, b) => Number(b.ingredientId === ingredientId) - Number(a.ingredientId === ingredientId),
  );
  for (const { product, chosenFor, useQuantity, isSubstitute } of exactFirst) {
    if (!product || bySku.has(product.sku)) continue;
    bySku.set(product.sku, { product, chosenFor, useQuantity, isSubstitute });
  }
  return [...bySku.values()].slice(0, MAX_SUGGESTIONS);
}

/**
 * The convert screen's starting point: this recipe's saved choices, else
 * the household's most recent choice for the same ingredient in another
 * recipe, else blank with a sensible buy rule. A choice made for a similar
 * ingredient is only ever offered, never filled in.
 */
export async function getConvertLines(
  recipeId: string,
  householdId: string,
  requirements: RecipeRequirement[],
): Promise<ConvertLine[]> {
  const [version, earlierChoices] = await Promise.all([
    getOcadoVersion(recipeId, householdId, requirements),
    findEarlierChoices(recipeId, householdId, requirements),
  ]);

  return requirements.map((requirement): ConvertLine => {
    const { ingredientId, name, category, amounts } = requirement;
    const recipeAmount = describeRequirement(amounts);
    const saved = version?.lines.get(ingredientId);
    const earlier = earlierChoices.get(ingredientId) ?? [];
    const before = earlier.find((e) => e.ingredientId === ingredientId);

    const base = {
      ingredientId,
      name,
      recipeAmount,
      requirement,
      previousAmount: saved && saved.recipeAmount !== recipeAmount ? saved.recipeAmount : null,
      suggestions: toSuggestions(earlier, ingredientId),
    };
    // "Save progress" stores unfinished lines too. One with no product yet is
    // still open to a product chosen elsewhere since.
    const isUnfinished = saved && !saved.product && saved.buyRule !== "NEVER";

    if (saved && !(isUnfinished && before?.product)) {
      return {
        ...base,
        buyRule: saved.buyRule,
        useQuantity: saved.useQuantity,
        isSubstitute: saved.isSubstitute,
        product: saved.product,
        isSuggested: false,
      };
    }
    if (before) {
      return {
        ...base,
        buyRule: saved?.buyRule ?? before.buyRule,
        useQuantity: before.useQuantity,
        isSubstitute: before.isSubstitute,
        product: before.product,
        isSuggested: true,
      };
    }
    return {
      ...base,
      buyRule: defaultBuyRule(name, category),
      useQuantity: null,
      isSubstitute: false,
      product: null,
      isSuggested: false,
    };
  });
}

/** Every product this household has saved, so pasting a known link fills in the name and pack size. */
export async function listSavedProducts(householdId: string): Promise<SavedProduct[]> {
  return prisma.shopProduct.findMany({
    where: { householdId, shop: "OCADO" },
    select: PRODUCT_SELECT,
    orderBy: { name: "asc" },
  });
}
