"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireMember } from "@/lib/require-member";
import {
  describeRequirement,
  groupRequirements,
  isPositive,
  lineProblem,
  parseOcadoProductUrl,
  type ShopLineInput,
} from "./lines";

const BUY_RULES = ["ALWAYS", "CHECK", "NEVER"] as const;

function readText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

// Server action arguments come from the browser, so their TypeScript types
// are only a claim. Rebuilds each line from scratch instead of trusting it.
function readLine(raw: unknown): ShopLineInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const line = raw as Record<string, unknown>;
  const product = (typeof line.product === "object" ? line.product : null) as Record<string, unknown> | null;
  const buyRule = BUY_RULES.find((r) => r === line.buyRule);
  if (typeof line.ingredientId !== "string" || !buyRule) return null;
  return {
    ingredientId: line.ingredientId,
    buyRule,
    isSubstitute: line.isSubstitute === true,
    useQuantity: isPositive(line.useQuantity as number) ? (line.useQuantity as number) : null,
    product: product && {
      url: readText(product.url, 500),
      name: readText(product.name, 200),
      packQuantity: isPositive(product.packQuantity as number) ? (product.packQuantity as number) : null,
      packUnit: readText(product.packUnit, 30),
    },
  };
}

/**
 * Saves a household's Ocado version of a recipe, replacing whatever was
 * there. Unfinished lines are kept (without a product if its details are
 * incomplete), so a half-converted recipe can be picked up later; it just
 * isn't marked ready until every line is complete.
 */
export async function saveOcadoVersion(recipeId: string, rawLines: ShopLineInput[]): Promise<void> {
  const { householdId } = await requireMember();

  const recipe = await prisma.recipe.findUniqueOrThrow({
    where: { id: recipeId },
    select: {
      slug: true,
      ingredients: {
        select: {
          ingredientId: true,
          quantity: true,
          unit: true,
          ingredient: { select: { canonicalName: true, category: true } },
        },
      },
    },
  });
  const requirements = groupRequirements(
    recipe.ingredients.map((i) => ({
      ingredientId: i.ingredientId,
      name: i.ingredient.canonicalName,
      category: i.ingredient.category,
      quantity: i.quantity,
      unit: i.unit,
    })),
  );

  const submitted = new Map<string, ShopLineInput>();
  for (const raw of Array.isArray(rawLines) ? rawLines : []) {
    const line = readLine(raw);
    if (line) submitted.set(line.ingredientId, line);
  }

  // The recipe decides which lines exist, not the browser.
  const lines = requirements.map((requirement) => ({
    requirement,
    line: submitted.get(requirement.ingredientId) ?? null,
  }));
  const isReady = lines.length > 0 && lines.every(({ line }) => line !== null && lineProblem(line) === null);

  await prisma.$transaction(async (tx) => {
    const version = await tx.recipeShopVersion.upsert({
      where: { householdId_recipeId_shop: { householdId, recipeId, shop: "OCADO" } },
      create: { householdId, recipeId, shop: "OCADO", isReady },
      // Set explicitly: an update that changes nothing wouldn't otherwise
      // move updatedAt, which decides whose choice is suggested next time.
      update: { isReady, updatedAt: new Date() },
    });
    await tx.recipeShopLine.deleteMany({ where: { versionId: version.id } });

    for (const { requirement, line } of lines) {
      if (!line) continue;
      const parsed = line.product && parseOcadoProductUrl(line.product.url);
      let productId: string | null = null;
      if (line.product && parsed && isPositive(line.product.packQuantity) && line.product.packUnit) {
        const details = {
          name: line.product.name || parsed.name,
          url: parsed.url,
          packQuantity: line.product.packQuantity,
          packUnit: line.product.packUnit,
        };
        const where = { householdId_shop_sku: { householdId, shop: "OCADO" as const, sku: parsed.sku } };
        const existing = await tx.shopProduct.findUnique({ where, select: { id: true, packUnit: true } });
        // Every other recipe using this product measured it in the old unit
        // ("2" cubes isn't "2" g), so those amounts have to be entered again.
        if (existing && existing.packUnit !== details.packUnit) {
          const elsewhere = { productId: existing.id, versionId: { not: version.id }, buyRule: { not: "NEVER" as const } };
          await tx.recipeShopVersion.updateMany({ where: { lines: { some: elsewhere } }, data: { isReady: false } });
          await tx.recipeShopLine.updateMany({ where: elsewhere, data: { useQuantity: null } });
        }
        const product = await tx.shopProduct.upsert({
          where,
          create: { householdId, shop: "OCADO", sku: parsed.sku, ...details },
          update: details,
        });
        productId = product.id;
      }
      await tx.recipeShopLine.create({
        data: {
          versionId: version.id,
          ingredientId: requirement.ingredientId,
          productId,
          buyRule: line.buyRule,
          useQuantity: line.useQuantity,
          isSubstitute: line.isSubstitute,
          recipeAmount: describeRequirement(requirement.amounts),
        },
      });
    }
  });

  revalidatePath("/", "layout");
  redirect(`/recipes/${recipe.slug}`);
}

/** Removes this household's Ocado version. The recipe itself and the saved products stay. */
export async function deleteOcadoVersion(recipeId: string): Promise<void> {
  const { householdId } = await requireMember();
  const recipe = await prisma.recipe.findUniqueOrThrow({ where: { id: recipeId }, select: { slug: true } });
  await prisma.recipeShopVersion.deleteMany({ where: { householdId, recipeId, shop: "OCADO" } });
  revalidatePath("/", "layout");
  redirect(`/recipes/${recipe.slug}`);
}
