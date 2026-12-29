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
}

/**
 * The convert screen's starting point: this recipe's saved choices, else
 * the household's most recent choice for the same ingredient in another
 * recipe, else blank with a sensible buy rule.
 */
export async function getConvertLines(
  recipeId: string,
  householdId: string,
  requirements: RecipeRequirement[],
): Promise<ConvertLine[]> {
  const version = await getOcadoVersion(recipeId, householdId, requirements);
  const missing = requirements.filter((r) => !version?.lines.has(r.ingredientId)).map((r) => r.ingredientId);

  const earlier =
    missing.length > 0
      ? await prisma.recipeShopLine.findMany({
          where: {
            ingredientId: { in: missing },
            version: { householdId, shop: "OCADO", recipeId: { not: recipeId } },
            OR: [{ productId: { not: null } }, { buyRule: "NEVER" }],
          },
          orderBy: { version: { updatedAt: "desc" } },
          distinct: ["ingredientId"],
          select: {
            ingredientId: true,
            buyRule: true,
            useQuantity: true,
            isSubstitute: true,
            product: { select: PRODUCT_SELECT },
            version: {
              select: {
                recipe: {
                  select: {
                    ingredients: {
                      select: {
                        ingredientId: true,
                        quantity: true,
                        unit: true,
                        ingredient: { select: { canonicalName: true, category: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        })
      : [];
  const earlierById = new Map(earlier.map((l) => [l.ingredientId, l]));

  return requirements.map((requirement) => {
    const { ingredientId, name, category, amounts } = requirement;
    const recipeAmount = describeRequirement(amounts);
    const base = { ingredientId, name, recipeAmount, requirement };

    const saved = version?.lines.get(ingredientId);
    if (saved) {
      return {
        ...base,
        buyRule: saved.buyRule,
        useQuantity: saved.useQuantity,
        isSubstitute: saved.isSubstitute,
        product: saved.product,
        isSuggested: false,
        previousAmount: saved.recipeAmount !== recipeAmount ? saved.recipeAmount : null,
      };
    }

    const before = earlierById.get(ingredientId);
    if (before) {
      const [theirs] = groupRequirements(
        before.version.recipe.ingredients
          .filter((i) => i.ingredientId === ingredientId)
          .map((i) => ({
            ingredientId,
            name: i.ingredient.canonicalName,
            category: i.ingredient.category,
            quantity: i.quantity,
            unit: i.unit,
          })),
      );
      return {
        ...base,
        buyRule: before.buyRule,
        useQuantity:
          (before.product && suggestUseQuantity(amounts, before.product.packUnit)) ??
          scaleFromPrevious(before.useQuantity, theirs?.amounts ?? [], amounts),
        isSubstitute: before.isSubstitute,
        product: before.product,
        isSuggested: true,
        previousAmount: null,
      };
    }

    return {
      ...base,
      buyRule: defaultBuyRule(name, category),
      useQuantity: null,
      isSubstitute: false,
      product: null,
      isSuggested: false,
      previousAmount: null,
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
