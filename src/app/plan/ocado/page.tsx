import Link from "next/link";
import BackLink from "@/components/BackLink";
import OcadoOrderList from "@/components/OcadoOrderList";
import { requireMemberOrRedirect } from "@/lib/require-member";
import { getWeekOrder, type WeekRecipe } from "@/lib/shops/weekOrder";

function RecipeNotice({ title, recipes, action }: { title: string; recipes: WeekRecipe[]; action: string }) {
  if (recipes.length === 0) return null;
  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
      <p className="font-medium">{title}</p>
      <ul className="mt-1 space-y-1">
        {recipes.map((recipe) => (
          <li key={recipe.slug} className="flex items-center justify-between gap-3">
            <span className="min-w-0">{recipe.name}</span>
            <Link href={`/recipes/${recipe.slug}/ocado`} className="shrink-0 font-medium underline">
              {action}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function OcadoOrderPage() {
  const { householdId } = await requireMemberOrRedirect();
  const { recipeCount, items, unconverted, stale } = await getWeekOrder(householdId);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-6">
      <BackLink className="text-sm text-zinc-500 hover:text-zinc-700" />

      <h1 className="mt-2 text-2xl font-semibold text-zinc-900">Ocado list</h1>
      <p className="mt-1 text-sm text-zinc-500">
        {recipeCount} recipe{recipeCount === 1 ? "" : "s"} this week
      </p>

      <RecipeNotice title="Not on this list yet" recipes={unconverted} action="Choose products" />
      <RecipeNotice title="Changed since you chose products" recipes={stale} action="Check" />

      {recipeCount === 0 ? (
        <p className="mt-8 text-zinc-500">Your week is empty. Add some recipes to build an Ocado list.</p>
      ) : items.length > 0 ? (
        <OcadoOrderList
          // Starts again from the plan when the plan changes, rather than
          // keeping ticks and counts that were for a different week.
          key={items.map((i) => `${i.product.id}:${i.packs}`).join()}
          items={items}
        />
      ) : (
        <p className="mt-8 text-zinc-500">None of this week&rsquo;s recipes have anything to buy from Ocado yet.</p>
      )}
    </main>
  );
}
