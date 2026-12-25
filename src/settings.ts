import type { HtmlMoments } from "./narrator.js";
import { didYouMean, Mistake, nearest, oneOf } from "./mistake.js";
import type { Severity } from "./types.js";

/** Every word a setting takes, and what is said about one that it doesn't. */

export const severities: readonly Severity[] = ["critical", "major", "minor"];
const moments: readonly HtmlMoments[] = ["fails", "checks", "all", false];
const starts = ["loaded", "opened"] as const;

/** Every variable the tool reads. The reference lists them from here. */
export const variables: Record<string, string> = {
  PROOF_BASE_URL: "The address of the app. Your `proof.config.ts` reads it.",
  PROOF_AGAINST: "The name of where it runs, shown in the player: `staging`.",
  PROOF_OUT: "The folder runs go into. Default: `out/` beside the config.",
  PROOF_TRAIL: "The module that reads the server's rows.",
  PROOF_COMMIT: "The version of the app, when the tool can't find it out.",
  PROOF_APP: "The app's folder on this machine, to read its version from.",
  PROOF_HARMLESS: "Secrets found that are harmless, by the names the search gives them, one a line.",
  PROOF_INTO: "A player to put the new proofs into.",
  PROOF_INLINE: "`0` keeps the recordings beside the page instead of inside it.",
  PROOF_VIDEO: "`1` also exports each proof as a video.",
  PROOF_CHROMIUM: "The browser to record with, instead of the one Playwright installed.",
  PROOF_MIN_HOLD: "How long a proof stands still at a check while it records, in milliseconds. Default: 0.",
  PROOF_TAIL_HOLD: "How long the recording goes on after the last thing, in milliseconds. Default: 200.",
};

/** Set by the tool for its own processes. */
const own = new Set(["PROOF_HAS_TRAIL", "PROOF_KEY", "PROOF_PARTS", "PROOF_COMMAND", "PROOF_RUN", "PROOF_FLAGS", "PROOF_OUTCOME", "PROOF_ASKED", "PROOF_CONFIG"]);

/** What to say about variables that look like one of the tool's, misspelt. They may be the flow's own, so nothing stops. */
export function misspelt(env: Record<string, string | undefined> = process.env): string[] {
  const names = new Map(Object.keys(variables).map((name) => [name.slice(6), name]));
  return Object.keys(env)
    .filter((name) => name.startsWith("PROOF_") && !(name in variables) && !own.has(name))
    .flatMap((name) => {
      const near: string | undefined = nearest(name.slice(6), names.keys());
      return near === undefined ? [] : [`${name} is not a variable of this tool. Did you mean PROOF_${near}?`];
    });
}

/** A variable that is on or off. */
export function isOn(name: string, unset: boolean): boolean {
  const value: string = (process.env[name] ?? "").trim().toLowerCase();
  if (value === "") return unset;
  if (["1", "true", "yes", "on"].includes(value)) return true;
  if (["0", "false", "no", "off"].includes(value)) return false;
  throw new Mistake(`${name} is 1 or 0, not "${process.env[name]}".`);
}

/** The settings a proof has besides Playwright's own. */
export const settings = ["shown", "recordingSize", "signedIn", "stampTraces", "stampAlso", "videoFrom", "htmlMoments", "mask", "htmlMask", "safeParams"] as const;
const playwrights = ["trace", "video", "screenshot", "channel", "baseURL", "locale", "headless", "viewport", "proxy", "scenario"];

function isSize(value: unknown): boolean {
  const { width, height } = (value ?? {}) as { width?: unknown; height?: unknown };
  return [width, height].every((each) => typeof each === "number" && Number.isInteger(each) && each >= 16 && each <= 7680);
}

/** Stops at the first of these settings that can't work, in one sentence. */
export function checkSettings(use: Record<string, unknown>): void {
  const wrong: string | undefined = Object.keys(use).find((name) => !(settings as readonly string[]).includes(name) && !playwrights.includes(name) && nearSetting(name) !== undefined);
  if (wrong !== undefined) throw new Mistake(`There is no setting ${wrong}. Did you mean ${nearSetting(wrong)}?`);
  if (use.htmlMoments !== undefined) oneOf(use.htmlMoments, moments, "htmlMoments");
  if (use.videoFrom !== undefined) oneOf(use.videoFrom, starts, "videoFrom");
  if (use.recordingSize !== undefined && !isSize(use.recordingSize)) {
    throw new Mistake(`recordingSize is a width and a height in whole pixels, such as { width: 1280, height: 720 }, not ${JSON.stringify(use.recordingSize)}.`);
  }
  if (use.shown !== undefined && typeof use.shown !== "string") throw new Mistake(`shown is the name of a person, such as "member", not ${JSON.stringify(use.shown)}.`);
  if (use.signedIn !== undefined) checkPeople(use.signedIn);
  for (const name of ["stampAlso", "safeParams"]) {
    const value: unknown = use[name];
    if (value !== undefined && !(Array.isArray(value) && value.every((each) => typeof each === "string"))) throw new Mistake(`${name} is a list of texts, such as ["…"], not ${JSON.stringify(value)}.`);
  }
}

function nearSetting(name: string): string | undefined {
  return settings.find((each) => each.toLowerCase() === name.toLowerCase()) ?? (name.length < 6 ? undefined : nearest(name, settings));
}

function checkPeople(people: unknown): void {
  if (typeof people !== "object" || people === null || Array.isArray(people)) throw new Mistake('signedIn says for each person how they sign in, such as { member: ".auth/member.json" }.');
  for (const [name, how] of Object.entries(people)) {
    if (typeof how === "string" || typeof (how as { signIn?: unknown } | null)?.signIn === "function") continue;
    throw new Mistake(`signedIn.${name} is the path of a saved sign-in, or { account, signIn: async (page) => { … } }.`);
  }
}

/** Stops at an option the reporter doesn't have. */
export function checkOptions(given: object, known: readonly string[]): void {
  // Playwright adds its own: configDir, and names that start with a line.
  const wrong: string | undefined = Object.keys(given).find((name) => !known.includes(name) && name !== "configDir" && !name.startsWith("_"));
  if (wrong !== undefined) throw new Mistake(`The reporter has no option ${wrong}.${didYouMean(wrong, known)} It has: ${known.join(", ")}.`);
}

/** Someone the flow calls almost, but not quite, like a person it knows. Numbers tell people apart on purpose. */
export function almost(name: string, known: Iterable<string>): string | undefined {
  const all: string[] = [...known];
  const plain = (text: string): string => text.toLowerCase().replace(/[\d\s_-]+/g, "");
  if (all.includes(name)) return undefined;
  const near: string | undefined = nearest(name, all) ?? all.find((each) => each.toLowerCase() === name.toLowerCase());
  return near !== undefined && (plain(near) !== plain(name) || near.toLowerCase() === name.toLowerCase()) ? near : undefined;
}
