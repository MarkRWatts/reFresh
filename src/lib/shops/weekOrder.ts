import { prisma } from "@/lib/db";
import { getCurrentPlanRecipes } from "@/lib/mealplan/queries";
import { groupRequirements, isVersionStale } from "./lines";
import { buildOrder, type OrderItem } from "./order";

export interface WeekRecipe {
  slug: string;
  name: string;
}

export interface WeekOrder {
  /** How many recipes are planned, converted or not. */
  recipeCount: number;
  items: OrderItem[];
  /** Planned recipes with no finished Ocado version: nothing on the list covers them. */
  unconverted: WeekRecipe[];
  /** On the list, but the recipe has changed since it was converted. */
  stale: WeekRecipe[];
}

export async function getWeekOrder(householdId: string): Promise<WeekOrder> {
  const planned = await getCurrentPlanRecipes(householdId);
  const ids = planned.map((r) => r.id);

  const [versions, ingredients] = await Promise.all([
    prisma.recipeShopVersion.findMany({
      where: { householdId, shop: "OCADO", isReady: true, recipeId: { in: ids } },
      select: {
        recipeId: true,
        lines: {
          select: {
            ingredientId: true,
            recipeAmount: true,
            buyRule: true,
            useQuantity: true,
            product: {
              select: { id: true, sku: true, name: true, url: true, packQuantity: true, packUnit: true },
            },
          },
        },
      },
    }),
    prisma.recipeIngredient.findMany({
      where: { recipeId: { in: ids } },
      select: {
        recipeId: true,
        ingredientId: true,
        quantity: true,
        unit: true,
        ingredient: { select: { canonicalName: true, category: true } },
      },
    }),
  ]);
  const versionByRecipe = new Map(versions.map((v) => [v.recipeId, v]));

  const converted = planned.flatMap((recipe) => {
    const version = versionByRecipe.get(recipe.id);
    return version ? [{ recipe, version }] : [];
  });

  return {
    recipeCount: planned.length,
    items: buildOrder(
      converted.map(({ recipe, version }) => ({
        recipeName: recipe.name,
        multiplier:
          recipe.planServings != null && recipe.baseServings ? recipe.planServings / recipe.baseServings : 1,
        lines: version.lines,
      })),
    ),
    unconverted: planned
      .filter((r) => !versionByRecipe.has(r.id))
      .map(({ slug, name }) => ({ slug, name })),
    stale: converted
      .filter(({ recipe, version }) =>
        isVersionStale(
          groupRequirements(
            ingredients
              .filter((i) => i.recipeId === recipe.id)
              .map((i) => ({
                ingredientId: i.ingredientId,
                name: i.ingredient.canonicalName,
                category: i.ingredient.category,
                quantity: i.quantity,
                unit: i.unit,
              })),
          ),
          version.lines,
        ),
      )
      .map(({ recipe }) => ({ slug: recipe.slug, name: recipe.name })),
  };
}
