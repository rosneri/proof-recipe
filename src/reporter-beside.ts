import { pathToFileURL } from "node:url";
import ProofReporter, { type ProofReporterOptions } from "./reporter.js";

/**
 * The reporter for a run that was given `--reporter`, which replaces every one in the config. It reads
 * there which options ours was given, so nothing it was told is lost. Only the command uses this.
 */
async function givenInConfig(): Promise<ProofReporterOptions> {
  const path: string | undefined = process.env.PROOF_CONFIG;
  if (!path) return {};
  const loaded = (await import(pathToFileURL(path).href)) as { default?: { default?: unknown } };
  const { reporter } = (loaded.default?.default ?? loaded.default ?? {}) as { reporter?: unknown };
  const ours: unknown = Array.isArray(reporter) ? reporter.find((each) => Array.isArray(each) && /proof-recipe\/reporter$|src\/reporter(\.ts)?$/.test(String(each[0]))) : undefined;
  return (Array.isArray(ours) && (ours[1] as ProofReporterOptions | undefined)) || {};
}

const given: ProofReporterOptions = await givenInConfig();

export default class extends ProofReporter {
  constructor() {
    super(given);
  }
}
