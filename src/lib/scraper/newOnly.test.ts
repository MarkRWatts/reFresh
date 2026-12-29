import { describe, expect, it } from "vitest";
import { selectNewEntries } from "./newOnly";

const ID_A = "69e0c9b84af8f3547a64b22d";
const ID_B = "6b070f58d0ecf97ca868127b";
const entry = (path: string) => ({
  url: `https://www.hellofresh.co.uk/recipes/${path}`,
  lastmod: "2026-12-01",
});

describe("selectNewEntries", () => {
  it("keeps only recipes that aren't in the database, with no cache to go by", () => {
    const known = entry(`pie-${ID_A}`);
    const fresh = entry(`curry-${ID_B}`);
    expect(selectNewEntries([known, fresh], new Set([ID_A]), {})).toEqual([fresh]);
  });

  it("matches a known recipe by id even if its slug or path changed", () => {
    const moved = entry(`market/renamed-pie-${ID_A}`);
    expect(selectNewEntries([moved], new Set([ID_A]), {})).toEqual([]);
  });

  it("matches old recipes with no hex id by their whole slug", () => {
    expect(selectNewEntries([entry("old-pie-12")], new Set(["old-pie-12"]), {})).toEqual([]);
  });

  it("skips a URL known to redirect to an existing recipe", () => {
    const redirecting = entry(`pie-v2-${ID_B}`);
    const manifest = {
      [redirecting.url]: {
        lastmod: null,
        scrapedAt: "2026-12-29T00:00:00Z",
        status: "ok" as const,
        finalUrl: entry(`pie-${ID_A}`).url,
      },
    };
    expect(selectNewEntries([redirecting], new Set([ID_A]), manifest)).toEqual([]);
  });
});
