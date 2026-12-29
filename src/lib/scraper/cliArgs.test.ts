import { describe, expect, it } from "vitest";
import { parseArgs } from "./cliArgs";

describe("parseArgs", () => {
  it("defaults to a full run", () => {
    expect(parseArgs([])).toMatchObject({ newOnly: false, force: false, limit: null });
  });

  it("reads --new-only alongside other flags", () => {
    expect(parseArgs(["--new-only", "--limit=5"])).toMatchObject({ newOnly: true, limit: 5 });
  });

  it("rejects a mistyped flag instead of doing a full run", () => {
    expect(() => parseArgs(["--newonly"])).toThrow("Unknown option: --newonly");
  });

  it("rejects --new-only with --force", () => {
    expect(() => parseArgs(["--new-only", "--force"])).toThrow("can't be combined");
  });
});
