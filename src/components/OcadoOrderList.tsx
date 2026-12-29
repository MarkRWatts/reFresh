"use client";

import { ExternalLink, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { formatPackAmount } from "@/lib/shops/lines";
import type { OrderItem } from "@/lib/shops/order";

const STEP_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 disabled:opacity-40";

export default function OcadoOrderList({ items }: { items: OrderItem[] }) {
  // Things to look for at home start unticked: buying a second jar of
  // something is the mistake "Check at home first" is there to prevent.
  const [choices, setChoices] = useState(
    () => new Map(items.map((i) => [i.product.id, { wanted: !i.checkFirst, packs: i.packs }])),
  );

  function update(id: string, change: Partial<{ wanted: boolean; packs: number }>) {
    setChoices((all) => new Map(all).set(id, { ...all.get(id)!, ...change }));
  }

  const wanted = [...choices.values()].filter((c) => c.wanted);
  const packs = wanted.reduce((sum, c) => sum + c.packs, 0);

  function renderItem({ product, needed, recipeNames }: OrderItem) {
    const choice = choices.get(product.id)!;
    return (
      <li key={product.id} className="flex items-start gap-3 border-b border-zinc-200 py-3">
        <input
          id={`want-${product.id}`}
          type="checkbox"
          checked={choice.wanted}
          onChange={(e) => update(product.id, { wanted: e.target.checked })}
          className="mt-0.5 h-5 w-5 shrink-0"
        />
        <div className={`min-w-0 flex-1 ${choice.wanted ? "" : "opacity-50"}`}>
          <label htmlFor={`want-${product.id}`} className="text-sm font-medium text-zinc-900">
            {product.name}
          </label>
          <p className="text-xs text-zinc-500">
            Uses {formatPackAmount(needed, product.packUnit)}, pack is{" "}
            {formatPackAmount(product.packQuantity, product.packUnit)}
          </p>
          <p className="text-xs text-zinc-400">{recipeNames.join(", ")}</p>
          <a
            href={product.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline"
          >
            Open on Ocado <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={`One fewer ${product.name}`}
            disabled={!choice.wanted || choice.packs <= 1}
            onClick={() => update(product.id, { packs: choice.packs - 1 })}
            className={STEP_BUTTON}
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-5 text-center text-sm font-medium tabular-nums" aria-label={`Packs of ${product.name}`}>
            {choice.wanted ? choice.packs : 0}
          </span>
          <button
            type="button"
            aria-label={`One more ${product.name}`}
            disabled={!choice.wanted}
            onClick={() => update(product.id, { packs: choice.packs + 1 })}
            className={STEP_BUTTON}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </li>
    );
  }

  // Read by the browser extension in /extension, which fills the Ocado basket.
  const order = items.flatMap(({ product }) => {
    const choice = choices.get(product.id)!;
    return choice.wanted ? [{ sku: product.sku, name: product.name, packs: choice.packs }] : [];
  });

  const toBuy = items.filter((i) => !i.checkFirst);
  const toCheck = items.filter((i) => i.checkFirst);

  return (
    <div data-ocado-order={JSON.stringify(order)}>
      {toBuy.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">To buy</h2>
          <ul>{toBuy.map(renderItem)}</ul>
        </section>
      )}
      {toCheck.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Check at home first</h2>
          <p className="mt-1 text-xs text-zinc-500">Tick anything you need to buy.</p>
          <ul>{toCheck.map(renderItem)}</ul>
        </section>
      )}
      <p className="mt-4 text-sm font-medium text-zinc-700" role="status">
        {packs} pack{packs === 1 ? "" : "s"} of {wanted.length} product{wanted.length === 1 ? "" : "s"}
      </p>
    </div>
  );
}
