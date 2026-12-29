import { expect as playwrights } from "@playwright/test";
import { comparedNothing, following, refused } from "./watch.js";

/**
 * Playwright's `expect`, which also tells a check what it was handed. A check gets the promise of an
 * assertion, often one that began earlier or is already over, and has to know that it is one.
 * A comparison that fails while a check's argument is being written gives the check its error, so
 * the check fails under its own name.
 */

type Expect = typeof playwrights;

/** Those that wait for an element, a page or a function. All others compare the value as it is. */
const waiting = /^(toBe(Attached|Checked|Disabled|Editable|Empty|Enabled|Focused|Hidden|InViewport|OK|Visible)|toContain(Class|Text)|toHave(Accessible\w+|Attribute|Class|Count|CSS|Id|JSProperty|Role|Screenshot|Text|Title|URL|Values?)|toMatchAriaSnapshot|toPass)$/;
const comparing = /^to(Be|BeCloseTo|BeDefined|BeFalsy|BeGreaterThan(OrEqual)?|BeInstanceOf|BeLessThan(OrEqual)?|BeNaN|BeNull|BeTruthy|BeUndefined|Contain|ContainEqual|Equal|HaveLength|HaveProperty|Match|MatchObject|StrictEqual)$/;

function pageOf(actual: unknown): unknown {
  const it = actual as { _type?: string; _frame?: { _page?: unknown } } | null | undefined;
  return it?._type === "Page" ? it : it?._frame?._page;
}

function elementOf(actual: unknown): unknown {
  return typeof actual === "object" && actual !== null && "_selector" in actual && "_frame" in actual ? actual : undefined;
}

/** What was compared instead of what it shows or gives, or undefined for a real value. */
function hollow(actual: unknown): string | undefined {
  if (typeof actual !== "object" || actual === null) return undefined;
  if ("_selector" in actual && "_frame" in actual) return "the element itself, not anything it shows";
  if (typeof (actual as { then?: unknown }).then === "function") return "a promise, not the value it gives";
  return undefined;
}

type Matchers = Record<string, unknown>;

function matchersOf(matchers: Matchers, actual: unknown, promised = false): Matchers {
  return new Proxy(matchers, {
    get(target, name, receiver) {
      const value: unknown = Reflect.get(target, name, receiver);
      if (typeof name !== "string") return value;
      if (name === "not" || name === "resolves" || name === "rejects") return matchersOf(value as Matchers, actual, promised || name !== "not");
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        const nothing: string | undefined = !promised && comparing.test(name) && !waiting.test(name) ? hollow(actual) : undefined;
        try {
          return following(() => (value as (...all: unknown[]) => unknown)(...args), { page: pageOf(actual), element: elementOf(actual), ...(nothing && { nothing }) });
        } catch (error) {
          return refused(error);
        }
      };
    },
  });
}

function told(from: Expect): Expect {
  return new Proxy(from, {
    apply: (target, self, args: [unknown]) => matchersOf(Reflect.apply(target, self, args) as unknown as Matchers, args[0]),
    get(target, name, receiver) {
      const value: unknown = Reflect.get(target, name, receiver);
      if (name === "soft") return told(value as Expect);
      if (name === "configure" || name === "extend") return (...args: unknown[]) => told((value as (...all: unknown[]) => Expect)(...args));
      // What it polls is a function, which is fine to compare.
      if (name === "poll") return (...args: unknown[]) => matchersOf((value as (...all: unknown[]) => Matchers)(...args), undefined);
      return value;
    },
  });
}

export const expect: Expect = told(playwrights);

/**
 * A page object often takes `expect` from Playwright itself. The versions that keep their comparisons
 * where they can be reached tell it here; the later ones tell it when the comparison is over (see `watch`).
 */
const shared = (globalThis as Record<symbol, { matchers?: Record<string, (...args: unknown[]) => unknown> } | undefined>)[Symbol.for("$$jest-matchers-object")]?.matchers;
for (const [name, compare] of Object.entries(shared ?? {})) {
  if (!comparing.test(name) || typeof compare !== "function") continue;
  shared![name] = Object.assign(
    function (this: { promise?: string }, ...args: unknown[]): unknown {
      const nothing: string | undefined = this?.promise ? undefined : hollow(args[0]);
      if (nothing) comparedNothing(nothing);
      return compare.apply(this, args);
    },
    compare,
  );
}
