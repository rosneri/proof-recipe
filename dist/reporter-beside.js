import { pathToFileURL } from "node:url";
import ProofReporter from "./reporter.js";
/**
 * The reporter for a run that was given `--reporter`, which replaces every one in the config. It reads
 * there which options ours was given, so nothing it was told is lost. Only the command uses this.
 */
async function givenInConfig() {
    const path = process.env.PROOF_CONFIG;
    if (!path)
        return {};
    const loaded = (await import(pathToFileURL(path).href));
    const { reporter } = (loaded.default?.default ?? loaded.default ?? {});
    const ours = Array.isArray(reporter) ? reporter.find((each) => Array.isArray(each) && /proof-recipe\/reporter$|src\/reporter(\.ts)?$/.test(String(each[0]))) : undefined;
    return (Array.isArray(ours) && ours[1]) || {};
}
const given = await givenInConfig();
export default class extends ProofReporter {
    constructor() {
        super(given);
    }
}
