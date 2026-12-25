import { plain } from "./why.js";
import type { Claim, StepWatch, Tested } from "./watch.js";

/** Decides whether a check tested something and all of it held. */

/** What a check may be given: an assertion's promise, a function that makes assertions, or a value. */
export type Assertion = Promise<unknown> | (() => unknown) | boolean | null | undefined | void;

type Answer = "nothing" | "true" | "from Playwright" | "other";

function isPlaywrights(value: object): boolean {
  return "_guid" in value && "_channel" in value;
}

function isLocator(value: unknown): boolean {
  return typeof value === "object" && value !== null && "_selector" in value && "_frame" in value;
}

function answerOf(value: unknown): Answer {
  if (value === undefined) return "nothing";
  if (value === true) return "true";
  if (Array.isArray(value)) {
    const answers = new Set<Answer>(value.map(answerOf));
    return answers.has("other") ? "other" : ((["from Playwright", "true"] as const).find((each) => answers.has(each)) ?? "nothing");
  }
  return typeof value === "object" && value !== null && isPlaywrights(value) ? "from Playwright" : "other";
}

function shown(value: unknown): string {
  if (typeof value === "function") return "a function";
  let text: string | undefined;
  try {
    text = typeof value === "string" ? JSON.stringify(value) : typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
  } catch {
    text = undefined;
  }
  if (text === undefined) return "a value";
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

const forms = `Give it something that can fail:
    await proof.check("The plan is Pro", expect(page.getByText("Pro")).toBeVisible());
    await proof.check("The plan is saved", async () => { expect(await planOf("ada")).toBe("pro"); });
For another assertion library, or a helper of your own, give back true.`;

function firstLine(error: unknown): string {
  const text: string = plain(error instanceof Error ? error.message : String((error as { message?: unknown } | null)?.message ?? error));
  return text.split("\n").find((line) => line.trim() !== "")?.trim() ?? "no message";
}

/** Thrown for a check that was written wrong, not for one that did not hold. */
export class UnclearCheck extends Error {}

/**
 * Waits for what a check was given. Returns when it held; throws when it did not, or when nothing
 * was tested. `soft` is the failure of a soft assertion: the check failed and the flow goes on.
 */
export async function judged(watch: StepWatch, claim: Claim, given: unknown): Promise<{ soft?: unknown; tested: string[] }> {
  const isPromise: boolean = typeof given === "object" && given !== null && typeof (given as { then?: unknown }).then === "function";
  const earlier: Tested[] = isPromise ? watch.alreadyRunning(claim) : [];
  const waitBefore: Tested | undefined = isPromise ? watch.waitBefore(claim) : undefined;
  if (isLocator(given)) {
    throw new UnclearCheck(`This check was given an element, which tests nothing by itself.\n${forms}`);
  }

  const value: unknown = typeof given === "function" ? await watch.within(claim, () => (given as () => unknown)()) : await given;
  if (isLocator(value)) {
    throw new UnclearCheck(`This check was given an element, which tests nothing by itself.\n${forms}`);
  }

  const unfinished: number = claim.own.filter((each) => !each.done).length;
  if (unfinished > 0) {
    throw new UnclearCheck(
      `${unfinished === 1 ? "An assertion" : `${unfinished} assertions`} inside this check had not finished when the check did. Is an "await" missing before ${unfinished === 1 ? "it" : "them"}?`,
    );
  }
  const broken: Tested | undefined = claim.own.find((each) => each.error !== undefined);
  // It threw nothing here, so it is a soft one, or the flow caught the error.
  const tested: string[] = [...new Set([...claim.own, ...earlier.filter((each) => each.done)].flatMap((each) => (each.what ? [each.what] : [])))];
  if (broken) return { soft: broken.error, tested };

  const answer: Answer = answerOf(value);
  if (answer === "other") {
    throw new UnclearCheck(
      value === false
        ? "This check was given false."
        : `This check was given ${shown(value)}, and nothing says what it should be. Compare it: expect(value).toBe(…), or give back true.`,
    );
  }
  if (answer === "true" || claim.own.length > 0) return { tested: tested.length > 0 ? tested : ["a value to be true"] };
  if (earlier.some((each) => each.done && each.error === undefined)) return { tested };
  if (answer === "from Playwright" && !claim.acted && waitBefore && waitBefore.error === undefined) return { tested: waitBefore.what ? [waitBefore.what] : [] };
  if (!watch.sees && (isPromise || typeof given === "function")) return { tested };
  throw new UnclearCheck(
    `This check tests nothing${claim.acted ? ": it only does something, or waits for a page to load" : ""}, so it can't be proved.\n${forms}`,
  );
}

export { firstLine };
