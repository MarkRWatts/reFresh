export interface CliArgs {
  limit: number | null;
  sample: number | null;
  concurrency: number;
  force: boolean;
  newOnly: boolean;
  delayMs: number;
}

/**
 * Parses scripts/scrape.ts's flags. Unknown flags are an error rather than
 * ignored: a mistyped `--new-only` would otherwise fall through to a full
 * run, which rewrites every existing recipe's ingredient lines.
 */
export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    limit: null,
    sample: null,
    concurrency: 5,
    force: false,
    newOnly: false,
    delayMs: 200,
  };
  for (const arg of argv) {
    const [key, rawValue] = arg.replace(/^--/, "").split("=");
    if (key === "limit") args.limit = Number(rawValue);
    else if (key === "sample") args.sample = Number(rawValue);
    else if (key === "concurrency") args.concurrency = Number(rawValue);
    else if (key === "force") args.force = true;
    else if (key === "new-only") args.newOnly = true;
    else if (key === "delay-ms") args.delayMs = Number(rawValue);
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (args.newOnly && args.force) {
    throw new Error("--new-only and --force can't be combined: --force re-processes existing recipes.");
  }
  return args;
}
