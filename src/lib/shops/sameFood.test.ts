import { describe, expect, it } from "vitest";
import { isSameFood } from "./sameFood";

describe("isSameFood", () => {
  it.each([
    ["reduced fat creme fraiche", "crème fraîche"],
    ["garlic clove", "garlic bulb"],
    ["flat leaf parsley", "parsley"],
    ["fresh root ginger", "ginger"],
    ["diced chicken thigh", "chicken thighs"],
    ["vegetable stock cube", "vegetable stock pot"],
    ["sliced mushroom", "closed cup mushrooms"],
    ["new potato", "new potatoes"],
  ])("matches %s with %s", (a, b) => expect(isSameFood(a, b)).toBe(true));

  it.each([
    ["garlic clove", "garlic mayonnaise"],
    ["garlic clove", "black garlic clove"],
    ["garlic clove", "clove"],
    ["baby spinach", "spinach and ricotta ravioli"],
    ["grated hard italian style cheese", "feta cheese"],
    ["red onion", "spring onion"],
    ["sliced mushroom", "wild mushroom paste"],
    ["chicken stock pot", "beef stock pot"],
    ["vine tomato", "finely chopped tomatoes with onion and garlic"],
    ["small", "large"],
  ])("keeps %s apart from %s", (a, b) => expect(isSameFood(a, b)).toBe(false));
});
