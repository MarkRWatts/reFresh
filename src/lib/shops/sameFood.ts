// Decides whether two catalogue ingredients are near enough the same food
// that a product bought for one is worth offering for the other. Sharing a
// word isn't enough ("garlic" is also in "garlic mayonnaise"), so the names
// have to match once words about cut, size or format are set aside.

const PHRASES: [RegExp, string][] = [
  [/\b(reduced|low|half|full|zero)[ -]fat\b/g, " "],
  [/\bflat[ -]leaf\b/g, " "],
  [/\bgarlic (clove|bulb)s?\b/g, "garlic"],
  [/\bstock (cube|pot|paste|powder)s?\b/g, "stock"],
  [/\bfree[ -]range\b/g, " "],
];

// Left out on purpose: "chopped" (tinned tomatoes), and "dried", "ground" and
// "smoked", which are all a different thing to buy.
const MINOR_WORDS = new Set(
  "baby british button closed cup diced echalion fresh grated large medium organic root shredded sliced small style".split(" "),
);

function coreWords(name: string): string {
  let text = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  for (const [phrase, replacement] of PHRASES) text = text.replace(phrase, replacement);
  return text
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !MINOR_WORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/(?<=o)es$|(?<!s)s$/, "") : word))
    .sort()
    .join(" ");
}

export function isSameFood(a: string, b: string): boolean {
  const core = coreWords(a);
  return core !== "" && core === coreWords(b);
}
