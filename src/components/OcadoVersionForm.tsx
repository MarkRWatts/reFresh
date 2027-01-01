"use client";

import { Check, ExternalLink } from "lucide-react";
import { useState, useTransition } from "react";
import type { ShopBuyRule } from "@/generated/prisma/client";
import { saveOcadoVersion } from "@/lib/shops/actions";
import {
  formatPackAmount,
  lineProblem,
  ocadoSearchUrl,
  parseOcadoProductUrl,
  suggestUseQuantity,
  type ShopLineInput,
} from "@/lib/shops/lines";
import type { ConvertLine, ProductSuggestion, SavedProduct } from "@/lib/shops/queries";

const BUY_RULE_LABELS: Record<ShopBuyRule, string> = {
  ALWAYS: "Buy every time",
  CHECK: "Check at home first",
  NEVER: "Don't buy",
};

const INPUT = "w-full rounded-lg border border-zinc-300 px-2 py-1.5 text-base sm:text-sm";

// Numbers stay as typed text until saved, so "0." or an empty box doesn't
// get rewritten under the cursor.
interface LineState {
  buyRule: ShopBuyRule;
  isSubstitute: boolean;
  url: string;
  name: string;
  packQuantity: string;
  packUnit: string;
  useQuantity: string;
}

function toText(n: number | null | undefined): string {
  return n == null ? "" : String(n);
}

function toNumber(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(n) ? n : null;
}

function initialState(line: ConvertLine): LineState {
  return {
    buyRule: line.buyRule,
    isSubstitute: line.isSubstitute,
    url: line.product?.url ?? "",
    name: line.product?.name ?? "",
    packQuantity: toText(line.product?.packQuantity),
    packUnit: line.product?.packUnit ?? "",
    useQuantity: toText(line.useQuantity),
  };
}

function toInput(ingredientId: string, state: LineState): ShopLineInput {
  return {
    ingredientId,
    buyRule: state.buyRule,
    isSubstitute: state.isSubstitute,
    useQuantity: toNumber(state.useQuantity),
    product: state.url.trim()
      ? {
          url: state.url,
          name: state.name,
          packQuantity: toNumber(state.packQuantity),
          packUnit: state.packUnit,
        }
      : null,
  };
}

export default function OcadoVersionForm({
  recipeId,
  lines,
  products,
}: {
  recipeId: string;
  lines: ConvertLine[];
  products: SavedProduct[];
}) {
  const [states, setStates] = useState(() => lines.map(initialState));
  const [failed, setFailed] = useState(false);
  const [isSaving, startSaving] = useTransition();

  const inputs = lines.map((line, i) => toInput(line.ingredientId, states[i]));
  const done = inputs.filter((input) => lineProblem(input) === null).length;
  const isComplete = done === lines.length;

  function update(index: number, change: Partial<LineState>) {
    setStates((all) => all.map((state, i) => (i === index ? { ...state, ...change } : state)));
  }

  function changeUrl(index: number, url: string) {
    const parsed = parseOcadoProductUrl(url);
    const current = parseOcadoProductUrl(states[index].url);
    if (!parsed || parsed.sku === current?.sku) return update(index, { url });

    // A different product: start its details again, from the saved copy when
    // the household has bought it for another recipe.
    const saved = products.find((p) => p.sku === parsed.sku);
    const [amount] = lines[index].requirement.amounts;
    const packUnit = saved?.packUnit ?? amount?.unit ?? "";
    update(index, {
      url,
      name: saved?.name ?? parsed.name,
      packQuantity: toText(saved?.packQuantity),
      packUnit,
      useQuantity: toText(suggestUseQuantity(lines[index].requirement.amounts, packUnit)),
    });
  }

  function choose(index: number, { product, useQuantity, isSubstitute }: Omit<ProductSuggestion, "chosenFor">) {
    update(index, {
      url: product.url,
      name: product.name,
      packQuantity: toText(product.packQuantity),
      packUnit: product.packUnit,
      useQuantity: toText(useQuantity),
      isSubstitute,
    });
  }

  function changePackUnit(index: number, packUnit: string) {
    const suggested = suggestUseQuantity(lines[index].requirement.amounts, packUnit);
    update(index, { packUnit, ...(suggested != null ? { useQuantity: String(suggested) } : {}) });
  }

  function save() {
    setFailed(false);
    startSaving(async () => {
      try {
        await saveOcadoVersion(recipeId, inputs);
      } catch (error) {
        // A successful save redirects, which Next signals by throwing.
        if (typeof error === "object" && error !== null && "digest" in error) {
          if (String(error.digest).startsWith("NEXT_REDIRECT")) throw error;
        }
        setFailed(true);
      }
    });
  }

  return (
    <form
      className="mt-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <ul className="space-y-3">
        {lines.map((line, i) => {
          const state = states[i];
          const problem = lineProblem(inputs[i]);
          const sku = parseOcadoProductUrl(state.url)?.sku;
          const hasProduct = sku !== undefined;
          const suggestions = line.suggestions.filter((s) => s.product.sku !== sku);
          return (
            <li key={line.ingredientId} className="rounded-2xl border border-zinc-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold capitalize text-zinc-900">{line.name}</h2>
                  <p className="text-xs text-zinc-500">
                    Recipe uses {line.recipeAmount}
                    {line.previousAmount && (
                      <span className="text-amber-700"> (was {line.previousAmount} when you saved this)</span>
                    )}
                  </p>
                </div>
                <select
                  aria-label={`When to buy ${line.name}`}
                  value={state.buyRule}
                  onChange={(e) => update(i, { buyRule: e.target.value as ShopBuyRule })}
                  className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-700"
                >
                  {(Object.keys(BUY_RULE_LABELS) as ShopBuyRule[]).map((rule) => (
                    <option key={rule} value={rule}>
                      {BUY_RULE_LABELS[rule]}
                    </option>
                  ))}
                </select>
              </div>

              {state.buyRule !== "NEVER" && (
                <div className="mt-3 space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <label htmlFor={`url-${line.ingredientId}`} className="text-zinc-500">
                        Ocado product link
                      </label>
                      <a
                        href={hasProduct ? state.url : ocadoSearchUrl(line.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                      >
                        {hasProduct ? "View on Ocado" : "Search Ocado"} <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <input
                      id={`url-${line.ingredientId}`}
                      type="text"
                      inputMode="url"
                      autoComplete="off"
                      placeholder="https://www.ocado.com/products/..."
                      value={state.url}
                      onChange={(e) => changeUrl(i, e.target.value)}
                      className={INPUT}
                    />
                    {suggestions.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Products you've used before for ${line.name}`}>
                        {suggestions.map((suggestion) => (
                          <li key={suggestion.product.sku}>
                            <button
                              type="button"
                              onClick={() => choose(i, suggestion)}
                              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-left text-xs text-emerald-800 hover:border-emerald-400"
                            >
                              <span className="block font-medium">Use {suggestion.product.name}</span>
                              <span className="block text-emerald-700">You buy this for {suggestion.chosenFor}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!hasProduct && products.length > 0 && (
                      <select
                        aria-label={`Choose one of your products for ${line.name}`}
                        value=""
                        onChange={(e) => {
                          const product = products.find((p) => p.sku === e.target.value);
                          if (!product) return;
                          choose(i, {
                            product,
                            useQuantity: suggestUseQuantity(line.requirement.amounts, product.packUnit),
                            isSubstitute: false,
                          });
                        }}
                        className={`${INPUT} mt-2 bg-white text-zinc-700`}
                      >
                        <option value="">Or choose one of your products</option>
                        {products.map((p) => (
                          <option key={p.sku} value={p.sku}>
                            {p.name} ({formatPackAmount(p.packQuantity, p.packUnit)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {hasProduct && (
                    <>
                      <label className="block">
                        <span className="mb-1 block text-xs text-zinc-500">Product name</span>
                        <input
                          type="text"
                          value={state.name}
                          onChange={(e) => update(i, { name: e.target.value })}
                          className={INPUT}
                        />
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <label>
                          <span className="mb-1 block text-xs text-zinc-500">Pack holds</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="500"
                            value={state.packQuantity}
                            onChange={(e) => update(i, { packQuantity: e.target.value })}
                            className={INPUT}
                          />
                        </label>
                        <label>
                          <span className="mb-1 block text-xs text-zinc-500">Measured in</span>
                          <input
                            type="text"
                            placeholder="g, ml, cube"
                            value={state.packUnit}
                            onChange={(e) => changePackUnit(i, e.target.value)}
                            className={INPUT}
                          />
                        </label>
                        <label>
                          <span className="mb-1 block text-xs text-zinc-500">
                            Recipe uses{state.packUnit.trim() && ` (${state.packUnit.trim()})`}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={state.useQuantity}
                            onChange={(e) => update(i, { useQuantity: e.target.value })}
                            className={INPUT}
                          />
                        </label>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-zinc-700">
                        <input
                          type="checkbox"
                          checked={state.isSubstitute}
                          onChange={(e) => update(i, { isSubstitute: e.target.checked })}
                          className="h-4 w-4"
                        />
                        This is a substitute, so remind me when I&rsquo;m cooking
                      </label>
                    </>
                  )}
                </div>
              )}

              <p className={`mt-3 flex items-center gap-1 text-xs ${problem ? "text-zinc-500" : "text-emerald-700"}`}>
                {!problem && <Check className="h-3.5 w-3.5" />}
                {problem ?? "Done"}
                {line.isSuggested && " · filled in from another recipe"}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isSaving}
          className="rounded-full border border-emerald-600 bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? "Saving…" : isComplete ? "Save as Ocado ready" : "Save progress"}
        </button>
        <p className="text-sm text-zinc-500" role="status">
          {failed ? (
            <span className="text-red-600">That didn&rsquo;t save. Check your connection and try again.</span>
          ) : (
            `${done} of ${lines.length} done`
          )}
        </p>
      </div>
    </form>
  );
}
