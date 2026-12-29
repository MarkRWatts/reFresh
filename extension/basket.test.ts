import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

interface Item {
  sku: string;
  name: string;
  packs: number;
}
interface Result {
  loggedIn: boolean;
  total?: string | null;
  items: (Item & { add: number; added: number; inBasket: number; problem: string | null })[];
}
let basket: { prepare(items: Item[]): Promise<Result>; fill(items: Item[]): Promise<Result> };

beforeAll(async () => {
  // @ts-expect-error -- a plain browser script that only sets a global
  await import("./basket.js");
  basket = (globalThis as unknown as { refreshOcadoBasket: typeof basket }).refreshOcadoBasket;
});
afterEach(() => vi.unstubAllGlobals());

/** A stand-in for Ocado that, like the real one, says "OK" while skipping what it can't add. */
function fakeOcado({
  products = {} as Record<string, { available: boolean }>,
  packs = {} as Record<string, number>,
  limit = 99,
  loggedIn = true,
}) {
  const posts: { productId: string; quantity: number }[][] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/") return new Response(`{"isLoggedIn":${loggedIn},"csrf":{"token":"t"}}`);
    if (url.includes("/products/bop")) {
      const sku = url.split("retailerProductId=")[1];
      return products[sku]
        ? json({ product: { productId: `id-${sku}`, retailerProductId: sku, ...products[sku] } })
        : json({}, 404);
    }
    if (init?.method === "POST") {
      const changes = JSON.parse(String(init.body));
      posts.push(changes);
      for (const { productId, quantity } of changes) {
        packs[productId] = Math.min(limit, (packs[productId] ?? 0) + quantity);
      }
      return json({});
    }
    return json({
      items: Object.entries(packs).map(([productId, quantity]) => ({ productId, quantity })),
      totals: { itemPriceAfterPromos: { currency: "GBP", amount: "12.50" } },
    });
  });
  return { posts, packs };
}

const GNOCCHI = { sku: "11111", name: "Gnocchi", packs: 3 };
const PARSLEY = { sku: "22222", name: "Parsley", packs: 1 };

async function run(items: Item[]) {
  return basket.fill((await basket.prepare(items)).items);
}

describe("filling the basket", () => {
  it("adds only what the basket is short of, and nothing the second time", async () => {
    const ocado = fakeOcado({
      products: { "11111": { available: true }, "22222": { available: true } },
      packs: { "id-11111": 1, other: 4 },
    });
    const first = await run([GNOCCHI, PARSLEY]);
    expect(ocado.posts).toEqual([
      [
        { productId: "id-11111", quantity: 2 },
        { productId: "id-22222", quantity: 1 },
      ],
    ]);
    expect(first.items.map((i) => i.added)).toEqual([2, 1]);
    expect(first.total).toBe("£12.50");

    await run([GNOCCHI, PARSLEY]);
    expect(ocado.posts).toHaveLength(1);
    expect(ocado.packs).toEqual({ "id-11111": 3, "id-22222": 1, other: 4 });
  });

  it("never takes anything out when the basket already has more", async () => {
    const ocado = fakeOcado({ products: { "22222": { available: true } }, packs: { "id-22222": 5 } });
    const result = await run([PARSLEY]);
    expect(ocado.posts).toEqual([]);
    expect(result.items[0]).toMatchObject({ added: 0, inBasket: 5, problem: null });
  });

  it("names products that are out of stock or gone, and still adds the rest", async () => {
    const ocado = fakeOcado({ products: { "11111": { available: false }, "22222": { available: true } } });
    const result = await run([GNOCCHI, { ...PARSLEY, sku: "33333" }, PARSLEY]);
    expect(result.items.map((i) => i.problem)).toEqual(["Out of stock", "No longer sold by Ocado", null]);
    expect(ocado.posts).toEqual([[{ productId: "id-22222", quantity: 1 }]]);
  });

  it("reports what is really in the basket when Ocado adds fewer", async () => {
    fakeOcado({ products: { "11111": { available: true } }, limit: 2 });
    const result = await run([GNOCCHI]);
    expect(result.items[0]).toMatchObject({ added: 2, problem: "Ocado only added up to 2 of 3" });
  });

  it("adds nothing when logged out", async () => {
    const ocado = fakeOcado({ products: { "11111": { available: true } }, loggedIn: false });
    expect(await basket.prepare([GNOCCHI])).toEqual({ loggedIn: false });
    expect(await basket.fill([GNOCCHI])).toEqual({ loggedIn: false });
    expect(ocado.posts).toEqual([]);
  });

  it("stops when Ocado's answers are not in the expected shape", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html></html>"));
    await expect(basket.prepare([GNOCCHI])).rejects.toThrow("needs updating");
  });
});
