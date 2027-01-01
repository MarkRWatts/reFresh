import { notFound } from "next/navigation";
import BackLink from "@/components/BackLink";
import OcadoVersionForm from "@/components/OcadoVersionForm";
import { getRecipeBySlug } from "@/lib/recipes/queries";
import { requireMemberOrRedirect } from "@/lib/require-member";
import { deleteOcadoVersion } from "@/lib/shops/actions";
import { groupRequirements } from "@/lib/shops/lines";
import { getConvertLines, getOcadoVersion, listSavedProducts } from "@/lib/shops/queries";

export default async function OcadoVersionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { householdId } = await requireMemberOrRedirect();
  const recipe = await getRecipeBySlug(slug, householdId);
  if (!recipe) notFound();

  const requirements = groupRequirements(
    recipe.ingredients.map((ri) => ({
      ingredientId: ri.ingredientId,
      name: ri.ingredient.canonicalName,
      category: ri.ingredient.category,
      quantity: ri.quantity,
      unit: ri.unit,
    })),
  );
  const [lines, products, version] = await Promise.all([
    getConvertLines(recipe.id, householdId, requirements),
    listSavedProducts(householdId),
    getOcadoVersion(recipe.id, householdId, requirements),
  ]);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-6">
      <BackLink className="text-sm text-zinc-500 hover:text-zinc-700" />

      <h1 className="mt-2 text-2xl font-semibold text-zinc-900">Ocado version of {recipe.name}</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Choose what you buy for each ingredient. Use a product you already buy, or paste a link from Ocado.
        {recipe.servings != null && ` Amounts are for ${recipe.servings} servings.`}
      </p>

      {lines.length === 0 ? (
        <p className="mt-8 text-zinc-500">This recipe has no ingredients to convert.</p>
      ) : (
        <OcadoVersionForm
          recipeId={recipe.id}
          lines={lines}
          products={products}
        />
      )}

      {version && (
        <form action={deleteOcadoVersion.bind(null, recipe.id)} className="mt-6 border-t border-zinc-200 pt-4">
          <button
            type="submit"
            className="rounded-full border border-red-200 bg-white px-4 py-1.5 text-sm font-medium text-red-600 hover:border-red-400 hover:bg-red-50"
          >
            Remove Ocado version
          </button>
          <p className="mt-1.5 text-xs text-zinc-500">The recipe and your saved products stay.</p>
        </form>
      )}
    </main>
  );
}
