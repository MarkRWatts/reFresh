import { describe, expect, it } from "vitest";
import { buildOrder, packsNeeded, type OrderInput, type OrderProduct } from "./order";

function product(id: string, packQuantity: number, packUnit = "g"): OrderProduct {
  return { id, sku: id, name: id, url: `https://www.ocado.com/products/${id}/1`, packQuantity, packUnit };
}
const gnocchi = product("gnocchi", 500);
const parsley = product("parsley", 30);
const cubes = product("cubes", 6, "cube");

function recipe(recipeName: string, lines: OrderInput["lines"], multiplier = 1): OrderInput {
  return { recipeName, multiplier, lines };
}

describe("packsNeeded", () => {
  it("rounds up, but not when the amount fits exactly", () => {
    expect(packsNeeded(350, 500)).toBe(1);
    expect(packsNeeded(501, 500)).toBe(2);
    expect(packsNeeded(0.1 + 0.2, 0.3)).toBe(1);
  });
});

describe("buildOrder", () => {
  it("adds recipes together before rounding to packs", () => {
    const order = buildOrder([
      recipe("A", [
        { buyRule: "ALWAYS", useQuantity: 350, product: gnocchi },
        { buyRule: "ALWAYS", useQuantity: 15, product: parsley },
      ]),
      recipe("B", [
        { buyRule: "ALWAYS", useQuantity: 350, product: gnocchi },
        { buyRule: "ALWAYS", useQuantity: 15, product: parsley },
      ]),
    ]);
    expect(order.map((i) => [i.product.id, i.needed, i.packs, i.recipeNames])).toEqual([
      ["gnocchi", 700, 2, ["A", "B"]],
      ["parsley", 30, 1, ["A", "B"]],
    ]);
  });

  it("scales to the planned servings", () => {
    const [item] = buildOrder([recipe("A", [{ buyRule: "ALWAYS", useQuantity: 350, product: gnocchi }], 2)]);
    expect(item.packs).toBe(2);
  });

  it("only asks to check at home when every recipe says so", () => {
    const check = { buyRule: "CHECK" as const, useQuantity: 1, product: cubes };
    expect(buildOrder([recipe("A", [check]), recipe("B", [check])])[0].checkFirst).toBe(true);
    expect(buildOrder([recipe("A", [check]), recipe("B", [{ ...check, buyRule: "ALWAYS" }])])[0].checkFirst).toBe(false);
  });

  it("leaves out skipped and unfinished lines", () => {
    expect(
      buildOrder([
        recipe("A", [
          { buyRule: "NEVER", useQuantity: 1, product: gnocchi },
          { buyRule: "ALWAYS", useQuantity: null, product: parsley },
          { buyRule: "ALWAYS", useQuantity: 1, product: null },
        ]),
      ]),
    ).toEqual([]);
  });
});
