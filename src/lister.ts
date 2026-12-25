import type { FullConfig, FullProject, Reporter } from "@playwright/test/reporter";
import { readFileSync, writeFileSync } from "node:fs";

/** Tells the command what a config really says, as Playwright reads it: its projects, their folders and addresses. */

export interface Listed {
  /** Playwright starts the app itself. */
  startsApp: boolean;
  /** Something of the config's own runs before the tests, and may start it. */
  setsUp?: true;
  projects: { name: string; folder: string; address?: string; /** The browser goes another way than this process does. */ byProxy?: true; matches: Pattern[]; ignores: Pattern[] }[];
}

/** What a config says about file names: a pattern, or a glob. */
export type Pattern = { source: string; flags: string } | string;

/** The variable that names the file it is written to. */
export const listedFile = "PROOF_LISTED";

function patterns(given: string | RegExp | (string | RegExp)[]): Pattern[] {
  return [given].flat().map((each) => (typeof each === "string" ? each : { source: each.source, flags: each.flags }));
}

/** Several servers are only told to Playwright's own parts, or else by the text of the config. */
function startsSome(config: FullConfig): boolean {
  const inner = Object.getOwnPropertySymbols(config).map((each) => (config as unknown as Record<symbol, { webServers?: unknown[] } | undefined>)[each]?.webServers);
  if (inner.some(Array.isArray)) return inner.some((each) => Array.isArray(each) && each.length > 0);
  return config.configFile !== undefined && /\bwebServer\b/.test(readFileSync(config.configFile, "utf8"));
}

/** Whether the browser is told to reach addresses otherwise than by asking the network. */
function byProxy({ proxy, launchOptions }: FullProject["use"]): boolean {
  return Boolean(proxy ?? launchOptions?.proxy) || (launchOptions?.args ?? []).some((each) => /^--(proxy|host-(resolver-)?rules)/.test(each));
}

export default class Lister implements Reporter {
  onBegin(config: FullConfig): void {
    // A server that some project starts by itself is of a newer Playwright, which has an empty list for none.
    const starts = (each: object): boolean => [(each as { webServer?: unknown }).webServer ?? []].flat().length > 0;
    const listed: Listed = {
      startsApp: starts(config) || config.projects.some(starts) || startsSome(config),
      ...(config.globalSetup && { setsUp: true as const }),
      projects: config.projects.map(({ name, testDir, use, testMatch, testIgnore }) => ({
        name,
        folder: testDir,
        ...(use.baseURL !== undefined && { address: use.baseURL }),
        ...(byProxy(use) && { byProxy: true as const }),
        matches: patterns(testMatch),
        ignores: patterns(testIgnore),
      })),
    };
    writeFileSync(process.env[listedFile]!, JSON.stringify(listed));
  }

  printsToStdio(): boolean {
    return true;
  }
}
