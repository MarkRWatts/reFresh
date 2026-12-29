import type { ManifestEntry } from "./cache";
import { parseRecipeUrlIds } from "./fieldParsers";
import type { SitemapEntry } from "./sitemap";

/**
 * The sitemap entries that aren't in the database yet. Goes by hfId rather
 * than the cache manifest, so it's right even when the cache is empty (it
 * isn't carried over between servers).
 *
 * A sitemap URL that redirects is stored under its *final* URL's id, so its
 * own id never appears in the database; the manifest's `finalUrl` is what
 * stops it looking new on every run.
 */
export function selectNewEntries(
  entries: SitemapEntry[],
  existingHfIds: ReadonlySet<string>,
  manifest: Readonly<Record<string, ManifestEntry>>,
): SitemapEntry[] {
  return entries.filter((entry) => {
    if (existingHfIds.has(parseRecipeUrlIds(entry.url).hfId)) return false;
    const finalUrl = manifest[entry.url]?.finalUrl;
    return !finalUrl || !existingHfIds.has(parseRecipeUrlIds(finalUrl).hfId);
  });
}
