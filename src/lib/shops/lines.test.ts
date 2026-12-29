import { describe, expect, it } from "vitest";
import {
  defaultBuyRule,
  describeRequirement,
  formatPackAmount,
  groupRequirements,
  isVersionStale,
  lineProblem,
  parseOcadoProductUrl,
  scaleFromPrevious,
  suggestUseQuantity,
  type ShopLineInput,
} from "./lines";

const GNOCCHI_URL = "https://www.ocado.com/products/rummo-gnocchi-di-patate-no-117/624269011";

describe("parseOcadoProductUrl", () => {
  it("reads the product number and a name from a product link", () => {
    expect(parseOcadoProductUrl(GNOCCHI_URL)).toEqual({
      sku: "624269011",
      url: GNOCCHI_URL,
      name: "Rummo Gnocchi Di Patate No 117",
    });
  });

  it("accepts a link without https, and drops tracking parameters", () => {
    const parsed = parseOcadoProductUrl(" www.ocado.com/products/rummo-gnocchi-di-patate-no-117/624269011?utm=x#top ");
    expect(parsed?.url).toBe(GNOCCHI_URL);
  });

  it("accepts the older link format", () => {
    expect(parseOcadoProductUrl("https://www.ocado.com/products/kallo-stock-cubes-12345011")?.sku).toBe("12345011");
  });

  it("rejects other sites, search pages and anything that isn't a link", () => {
    for (const input of [
      "",
      "gnocchi",
      "https://www.ocado.com/search?q=gnocchi",
      "https://www.ocado.com.example.com/products/x/624269011",
      "https://www.tesco.com/products/x/624269011",
      "javascript:alert(1)//www.ocado.com/products/x/624269011",
    ]) {
      expect(parseOcadoProductUrl(input), input).toBeNull();
    }
  });
});

describe("groupRequirements", () => {
  const row = { ingredientId: "a", name: "garlic", category: "PRODUCE" as const };

  it("adds up an ingredient the recipe lists twice, folding unit spellings together", () => {
    const [only, ...rest] = groupRequirements([
      { ...row, quantity: 50, unit: "grams" },
      { ...row, quantity: 25, unit: "g" },
    ]);
    expect(rest).toEqual([]);
    expect(describeRequirement(only.amounts)).toBe("75 g");
  });

  it("keeps different units apart", () => {
    const [only] = groupRequirements([
      { ...row, quantity: 1, unit: "clove" },
      { ...row, quantity: 5, unit: "g" },
    ]);
    expect(describeRequirement(only.amounts)).toBe("1 clove + 5 g");
  });

  it("describes a missing quantity as to taste", () => {
    const [only] = groupRequirements([{ ...row, quantity: null, unit: null }]);
    expect(describeRequirement(only.amounts)).toBe("to taste");
  });
});

describe("suggested amounts", () => {
  it("uses the recipe's amount when the pack is measured the same way", () => {
    expect(suggestUseQuantity([{ quantity: 350, unit: "g" }], "grams")).toBe(350);
  });

  it("doesn't guess across units, or for a bare count", () => {
    expect(suggestUseQuantity([{ quantity: 350, unit: "g" }], "ml")).toBeNull();
    expect(suggestUseQuantity([{ quantity: 1, unit: null }], "cube")).toBeNull();
  });

  it("reads a large bare number as a weight, but not a small one", () => {
    expect(suggestUseQuantity([{ quantity: 350, unit: null }], "g")).toBe(350);
    expect(suggestUseQuantity([{ quantity: 1, unit: null }], "g")).toBeNull();
  });

  it("scales the amount used in another recipe", () => {
    const sachet = (quantity: number) => [{ quantity, unit: "sachet" }];
    expect(scaleFromPrevious(1, sachet(1), sachet(2))).toBe(2);
    expect(scaleFromPrevious(1, sachet(1), [{ quantity: 2, unit: "g" }])).toBeNull();
  });
});

describe("formatPackAmount", () => {
  it("pluralises counted units only", () => {
    expect(formatPackAmount(1, "cube")).toBe("1 cube");
    expect(formatPackAmount(2, "cube")).toBe("2 cubes");
    expect(formatPackAmount(350, "g")).toBe("350 g");
  });
});

describe("defaultBuyRule", () => {
  it("skips water, checks cupboard items and buys the rest", () => {
    expect(defaultBuyRule("water for the sauce", "OTHER")).toBe("NEVER");
    expect(defaultBuyRule("watercress", "PRODUCE")).toBe("ALWAYS");
    expect(defaultBuyRule("olive oil", "PANTRY")).toBe("CHECK");
  });
});

describe("lineProblem", () => {
  const complete: ShopLineInput = {
    ingredientId: "a",
    buyRule: "ALWAYS",
    isSubstitute: false,
    useQuantity: 350,
    product: { url: GNOCCHI_URL, name: "Rummo Gnocchi", packQuantity: 500, packUnit: "g" },
  };

  it("passes a complete line, and one that's never bought", () => {
    expect(lineProblem(complete)).toBeNull();
    expect(lineProblem({ ...complete, buyRule: "NEVER", product: null, useQuantity: null })).toBeNull();
  });

  it("flags anything an order couldn't be worked out from", () => {
    expect(lineProblem({ ...complete, product: null })).not.toBeNull();
    expect(lineProblem({ ...complete, useQuantity: 0 })).not.toBeNull();
    expect(lineProblem({ ...complete, product: { ...complete.product!, packQuantity: null } })).not.toBeNull();
  });
});

describe("isVersionStale", () => {
  const requirements = groupRequirements([
    { ingredientId: "a", name: "gnocchi", category: "GRAIN_STARCH", quantity: 350, unit: "g" },
  ]);

  it("notices a changed amount, an added ingredient and a removed one", () => {
    expect(isVersionStale(requirements, [{ ingredientId: "a", recipeAmount: "350 g" }])).toBe(false);
    expect(isVersionStale(requirements, [{ ingredientId: "a", recipeAmount: "300 g" }])).toBe(true);
    expect(isVersionStale(requirements, [])).toBe(true);
    expect(isVersionStale([], [{ ingredientId: "a", recipeAmount: "350 g" }])).toBe(true);
  });
});
