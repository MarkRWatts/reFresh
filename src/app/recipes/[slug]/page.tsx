import { ExternalLink, FileText, GitFork, Pencil, ShoppingBasket, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import PlanToggleButton from "@/components/PlanToggleButton";
import FavouriteToggleButton from "@/components/FavouriteToggleButton";
import PrintButton from "@/components/PrintButton";
import IngredientsPanel from "@/components/IngredientsPanel";
import BackLink from "@/components/BackLink";
import RecipeImagePlaceholder from "@/components/RecipeImagePlaceholder";
import { getCurrentPlanRecipeIds } from "@/lib/mealplan/queries";
import { PROTEIN_BADGE_STYLES, PROTEIN_LABELS } from "@/lib/recipes/filterPresets";
import { hasUsableImage } from "@/lib/recipes/imageUrl";
import { localRecipeImageDimensions } from "@/lib/pdfImport/imageStorage";
import { getRecipeBySlug } from "@/lib/recipes/queries";
import { parseRecipeSteps } from "@/lib/recipes/steps";
import { cloneRecipe } from "@/lib/recipes/customRecipeActions";
import { groupRequirements } from "@/lib/shops/lines";
import { getOcadoVersion } from "@/lib/shops/queries";
import { requireMemberOrRedirect } from "@/lib/require-member";

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium ${className}`}>
      {children}
    </span>
  );
}

function NutritionRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-zinc-500">{label}</dt>
      <dd className="text-right font-medium text-zinc-700">{value}</dd>
    </>
  );
}

export default async function RecipeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { householdId } = await requireMemberOrRedirect();
  const recipe = await getRecipeBySlug(slug, householdId);
  if (!recipe) notFound();
  const steps = parseRecipeSteps(recipe.steps);
  const coverDimensions = hasUsableImage(recipe.imageUrl) ? await localRecipeImageDimensions(recipe.imageUrl) : null;
  const planRecipeIds = await getCurrentPlanRecipeIds(householdId);
  const ocadoVersion = await getOcadoVersion(
    recipe.id,
    householdId,
    groupRequirements(
      recipe.ingredients.map((ri) => ({
        ingredientId: ri.ingredientId,
        name: ri.ingredient.canonicalName,
        category: ri.ingredient.category,
        quantity: ri.quantity,
        unit: ri.unit,
      })),
    ),
  );
  const hasNutrition = [
    recipe.calories,
    recipe.fatGrams,
    recipe.saturatedFatGrams,
    recipe.carbsGrams,
    recipe.sugarGrams,
    recipe.proteinGrams,
    recipe.fiberGrams,
    recipe.saltGrams,
  ].some((v) => v != null);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6">
      <BackLink className="text-sm text-zinc-500 hover:text-zinc-700 print:hidden" />

      <div className="mt-4 grid gap-6 sm:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 sm:order-1">
          <h1 className="text-2xl font-semibold text-zinc-900">{recipe.name}</h1>
          {recipe.subtitle && <p className="mt-1 text-zinc-500">{recipe.subtitle}</p>}

          <div className="mt-4 flex flex-wrap gap-2">
            {ocadoVersion?.isReady && (
              <Badge className="border-purple-200 bg-purple-50 text-purple-700">
                <ShoppingBasket className="h-3.5 w-3.5" /> Ocado ready
              </Badge>
            )}
            {recipe.isPdfImport && (
              <Badge className="border-sky-200 bg-sky-50 text-sky-700">
                <FileText className="h-3.5 w-3.5" /> From a card scan
              </Badge>
            )}
            {recipe.isUserCreated && !recipe.isPdfImport && (
              <Badge className="border-violet-200 bg-violet-50 text-violet-700">My recipe</Badge>
            )}
            <Badge className={PROTEIN_BADGE_STYLES[recipe.proteinType]}>
              {PROTEIN_LABELS[recipe.proteinType]}
            </Badge>
            {recipe.calories != null && (
              <Badge className="border-zinc-200 bg-zinc-50 text-zinc-600">
                {recipe.calories} kcal
              </Badge>
            )}
            {recipe.cookMinutes != null && (
              <Badge className="border-zinc-200 bg-zinc-50 text-zinc-600">
                {recipe.cookMinutes} min
              </Badge>
            )}
            {recipe.servings != null && (
              <Badge className="border-zinc-200 bg-zinc-50 text-zinc-600">
                Serves {recipe.servings}
              </Badge>
            )}
            {recipe.cuisine && (
              <Badge className="border-zinc-200 bg-zinc-50 text-zinc-600">{recipe.cuisine}</Badge>
            )}
            {recipe.ratingValue != null && (
              <Badge className="border-amber-200 bg-amber-50 text-amber-700">
                <Star className="h-3.5 w-3.5 fill-current" /> {recipe.ratingValue.toFixed(1)}
                {recipe.ratingCount != null && ` (${recipe.ratingCount})`}
              </Badge>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2 print:hidden">
            <PlanToggleButton recipeId={recipe.id} inPlan={planRecipeIds.has(recipe.id)} />
            <FavouriteToggleButton recipeId={recipe.id} isFavourite={recipe.isFavourite} />
            <PrintButton />
            <Link
              href={`/recipes/${recipe.slug}/ocado`}
              className="flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-sm font-medium text-zinc-700 hover:border-zinc-400"
            >
              <ShoppingBasket className="h-4 w-4" />
              {ocadoVersion ? "Edit Ocado version" : "Make Ocado version"}
            </Link>
            {recipe.isUserCreated ? (
              <Link
                href={`/recipes/${recipe.slug}/edit`}
                className="flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-sm font-medium text-zinc-700 hover:border-zinc-400"
              >
                <Pencil className="h-4 w-4" /> Edit recipe
              </Link>
            ) : (
              <form action={cloneRecipe.bind(null, recipe.id)}>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-sm font-medium text-zinc-700 hover:border-zinc-400"
                >
                  <GitFork className="h-4 w-4" /> Clone &amp; customize
                </button>
              </form>
            )}
          </div>

          {ocadoVersion && (ocadoVersion.isStale || !ocadoVersion.isReady) && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 print:hidden">
              {ocadoVersion.isStale
                ? "This recipe's ingredients have changed since you made the Ocado version. "
                : "The Ocado version isn't finished yet. "}
              <Link href={`/recipes/${recipe.slug}/ocado`} className="font-medium underline">
                {ocadoVersion.isStale ? "Check it" : "Finish it"}
              </Link>
            </p>
          )}

          {recipe.description && <p className="mt-4 text-zinc-600">{recipe.description}</p>}

          {recipe.sourceUrl && (
            <a
              href={recipe.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-sm text-emerald-700 hover:text-emerald-800 hover:underline print:hidden"
            >
              View original recipe on HelloFresh <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          {steps.length > 0 && (
            <div className="mt-8">
              <h2 className="text-lg font-semibold text-zinc-900">Instructions</h2>
              <ol className="mt-3 space-y-4">
                {steps.map((step, i) => (
                  <li key={i} className="flex gap-3 rounded-2xl border border-zinc-200 p-4">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-medium text-white">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      {step.heading && (
                        <p className="text-sm font-semibold text-zinc-900">{step.heading}</p>
                      )}
                      <p className="whitespace-pre-line text-sm text-zinc-700">{step.text}</p>
                      {step.imageUrl && (
                        <div className="relative mt-3 aspect-[4/3] w-full max-w-xs overflow-hidden rounded-xl bg-zinc-100">
                          <Image
                            src={step.imageUrl}
                            alt={step.caption ?? `Step ${i + 1}`}
                            fill
                            sizes="20rem"
                            className="object-cover"
                          />
                          {step.caption && (
                            <span className="absolute bottom-0 left-0 right-0 bg-black/50 px-2 py-1 text-xs font-medium text-white">
                              {step.caption}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <div className="order-1 sm:order-2">
          {hasUsableImage(recipe.imageUrl) && coverDimensions ? (
            // A known local image (card scan / cookbook photo) renders at its
            // own real aspect ratio rather than being forced into a fixed
            // landscape crop — those sources aren't reliably landscape the
            // way a scraped HelloFresh CDN photo is. See
            // localRecipeImageDimensions.
            <Image
              src={recipe.imageUrl}
              alt={recipe.name}
              width={coverDimensions.width}
              height={coverDimensions.height}
              sizes="(min-width: 640px) 20rem, 100vw"
              className="h-auto w-full rounded-2xl bg-zinc-100"
              priority
            />
          ) : (
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-zinc-100">
              {hasUsableImage(recipe.imageUrl) ? (
                <Image
                  src={recipe.imageUrl}
                  alt={recipe.name}
                  fill
                  sizes="(min-width: 640px) 20rem, 100vw"
                  className="object-cover"
                  priority
                />
              ) : (
                <RecipeImagePlaceholder />
              )}
            </div>
          )}

          <IngredientsPanel
            baseServings={recipe.servings}
            ingredients={recipe.ingredients.map((ri, i) => {
              const line = ocadoVersion?.lines.get(ri.ingredientId);
              const isFirstRow = recipe.ingredients.findIndex((r) => r.ingredientId === ri.ingredientId) === i;
              return {
                id: ri.id,
                quantity: ri.quantity,
                unit: ri.unit,
                name: ri.ingredient.canonicalName,
                ocado:
                  line?.product && line.buyRule !== "NEVER" && isFirstRow
                    ? {
                        name: line.product.name,
                        url: line.product.url,
                        packUnit: line.product.packUnit,
                        useQuantity: line.useQuantity,
                        isSubstitute: line.isSubstitute,
                      }
                    : undefined,
              };
            })}
          />

          {hasNutrition && (
            <div className="mt-4 rounded-2xl border border-zinc-200 p-4">
              <h2 className="text-sm font-semibold text-zinc-900">Nutrition</h2>
              <p className="mt-0.5 text-xs text-zinc-400">Per serving</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                {recipe.calories != null && (
                  <NutritionRow label="Calories" value={`${recipe.calories} kcal`} />
                )}
                {recipe.fatGrams != null && <NutritionRow label="Fat" value={`${recipe.fatGrams} g`} />}
                {recipe.saturatedFatGrams != null && (
                  <NutritionRow label="Saturates" value={`${recipe.saturatedFatGrams} g`} />
                )}
                {recipe.carbsGrams != null && (
                  <NutritionRow label="Carbs" value={`${recipe.carbsGrams} g`} />
                )}
                {recipe.sugarGrams != null && (
                  <NutritionRow label="Sugar" value={`${recipe.sugarGrams} g`} />
                )}
                {recipe.fiberGrams != null && (
                  <NutritionRow label="Fibre" value={`${recipe.fiberGrams} g`} />
                )}
                {recipe.proteinGrams != null && (
                  <NutritionRow label="Protein" value={`${recipe.proteinGrams} g`} />
                )}
                {recipe.saltGrams != null && (
                  <NutritionRow label="Salt" value={`${recipe.saltGrams} g`} />
                )}
              </dl>
            </div>
          )}

          {recipe.variants.length > 0 && (
            <div className="mt-4 rounded-2xl border border-zinc-200 p-4 print:hidden">
              <h2 className="text-sm font-semibold text-zinc-900">Similar variants</h2>
              <p className="mt-1 text-xs text-zinc-500">
                HelloFresh reuses this dish with a different side across other weeks.
              </p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {recipe.variants.map((variant) => (
                  <li key={variant.id}>
                    <Link
                      href={`/recipes/${variant.slug}`}
                      className="text-emerald-700 hover:text-emerald-800 hover:underline"
                    >
                      {variant.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
