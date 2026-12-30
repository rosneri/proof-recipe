import type { HtmlMoments } from "./narrator.js";
import { Mistake, nearest, oneOf, surelyMeant } from "./mistake.js";
import type { Severity } from "./types.js";

/** Every word a setting takes, and what is said about one that it doesn't. */

export const severities: readonly Severity[] = ["critical", "major", "minor"];
const moments: readonly HtmlMoments[] = ["fails", "checks", "all", false];
const starts = ["loaded", "opened"] as const;

/** Every variable the tool reads. The reference lists them from here. */
export const variables: Record<string, string> = {
  PROOF_BASE_URL: "The address of the app. Your `proof.config.ts` reads it.",
  PROOF_TITLE: "What the run is about, shown first in the player.",
  PROOF_LINK: "The address of the change or ticket it belongs to.",
  PROOF_AGAINST: "The name of where it runs, shown in the player: `staging`.",
  PROOF_OUT: "The folder runs go into. Default: `out/` beside the config.",
  PROOF_TRAIL: "The module that reads the server's rows.",
  PROOF_COMMIT: "The version of the app, when the tool can't find it out.",
  PROOF_APP: "The app's folder on this machine, to read its version from.",
  PROOF_HARMLESS: "Secrets found that are harmless, by the names the search gives them, one a line.",
  PROOF_BEFORE: "An earlier run or player to compare each proof with, or `last` for the newest run.",
  PROOF_INTO: "A player to put the new proofs into.",
  PROOF_INLINE: "`0` keeps the recordings beside the page instead of inside it.",
  PROOF_THEME: "A CSS file with your own colours and fonts, for the player and its videos.",
  PROOF_VIDEO: "`1` also exports each proof as a video.",
  PROOF_CHROMIUM: "The browser to record with, instead of the one Playwright installed.",
  PROOF_MIN_HOLD: "How long a proof stands still at a check while it records, in milliseconds. Default: 0.",
  PROOF_TAIL_HOLD: "How long the recording goes on after the last thing, in milliseconds. Default: 200.",
};

/** Set by the tool for its own processes. */
const own = new Set(["PROOF_HAS_TRAIL", "PROOF_KEY", "PROOF_PARTS", "PROOF_COMMAND", "PROOF_RUN", "PROOF_FLAGS", "PROOF_OUTCOME", "PROOF_ASKED", "PROOF_CONFIG", "PROOF_LISTED"]);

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

/** A variable that is a length of time. */
export function milliseconds(name: string, unset: number): number {
  const value: string = (process.env[name] ?? "").trim();
  if (value !== "" && !/^\d+$/.test(value)) throw new Mistake(`${name} is a number of milliseconds, such as 500, not "${value}".`);
  return value === "" ? unset : Number(value);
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
export function checkSettings(use: Record<string, unknown>, names: string[] = Object.keys(use)): void {
  for (const name of names) {
    const meant: string | undefined = settings.includes(name as never) || playwrights.includes(name) ? undefined : surelyMeant(name, settings);
    if (meant !== undefined) throw new Mistake(`There is no setting ${name}. Did you mean ${meant}? One of your own needs a name that is less like it.`);
  }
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

function checkPeople(people: unknown): void {
  if (typeof people !== "object" || people === null || Array.isArray(people)) throw new Mistake('signedIn says for each person how they sign in, such as { member: ".auth/member.json" }.');
  for (const [name, how] of Object.entries(people)) {
    if (typeof how === "string" || typeof (how as { signIn?: unknown } | null)?.signIn === "function") continue;
    throw new Mistake(`signedIn.${name} is the path of a saved sign-in, or { account, signIn: async (page) => { … } }.`);
  }
}

/** Stops at an option the reporter doesn't have, when it is one of ours misspelt. Newer versions of Playwright hand their own to every reporter. */
export function checkOptions(given: object, known: readonly string[]): void {
  for (const name of Object.keys(given)) {
    if (known.includes(name) || /^(configDir|onlyFailures|_.*)$/.test(name)) continue;
    const meant: string | undefined = nearest(name, known);
    if (meant !== undefined) throw new Mistake(`The reporter has no option ${name}. Did you mean ${meant}? It has: ${known.join(", ")}.`);
    process.stderr.write(`proof-recipe's reporter has no option ${name}. It has: ${known.join(", ")}.\n`);
  }
}

/** Someone the flow calls almost, but not quite, like a person it knows. Numbers tell people apart on purpose. */
export function almost(name: string, known: Iterable<string>): string | undefined {
  const all: string[] = [...known];
  if (all.includes(name)) return undefined;
  const letters = (text: string): string => [...text.toLowerCase()].sort().join("");
  // "adam" is not "ada", nor "users" "user": only the same letters in another order, or as capitals, are a slip.
  return all.find((each) => letters(each) === letters(name) && surelyMeant(name, [each]) !== undefined);
}
