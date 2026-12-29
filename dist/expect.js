import { expect as playwrights } from "@playwright/test";
import { comparedNothing, following, refused } from "./watch.js";
/** Those that wait for an element, a page or a function. All others compare the value as it is. */
const waiting = /^(toBe(Attached|Checked|Disabled|Editable|Empty|Enabled|Focused|Hidden|InViewport|OK|Visible)|toContain(Class|Text)|toHave(Accessible\w+|Attribute|Class|Count|CSS|Id|JSProperty|Role|Screenshot|Text|Title|URL|Values?)|toMatchAriaSnapshot|toPass)$/;
const comparing = /^to(Be|BeCloseTo|BeDefined|BeFalsy|BeGreaterThan(OrEqual)?|BeInstanceOf|BeLessThan(OrEqual)?|BeNaN|BeNull|BeTruthy|BeUndefined|Contain|ContainEqual|Equal|HaveLength|HaveProperty|Match|MatchObject|StrictEqual)$/;
function pageOf(actual) {
    const it = actual;
    return it?._type === "Page" ? it : it?._frame?._page;
}
function elementOf(actual) {
    return typeof actual === "object" && actual !== null && "_selector" in actual && "_frame" in actual ? actual : undefined;
}
/** What was compared instead of what it shows or gives, or undefined for a real value. */
function hollow(actual) {
    if (typeof actual !== "object" || actual === null)
        return undefined;
    if ("_selector" in actual && "_frame" in actual)
        return "the element itself, not anything it shows";
    if (typeof actual.then === "function")
        return "a promise, not the value it gives";
    return undefined;
}
function matchersOf(matchers, actual, promised = false) {
    return new Proxy(matchers, {
        get(target, name, receiver) {
            const value = Reflect.get(target, name, receiver);
            if (typeof name !== "string")
                return value;
            if (name === "not" || name === "resolves" || name === "rejects")
                return matchersOf(value, actual, promised || name !== "not");
            if (typeof value !== "function")
                return value;
            return (...args) => {
                const nothing = !promised && comparing.test(name) && !waiting.test(name) ? hollow(actual) : undefined;
                try {
                    return following(() => value(...args), { page: pageOf(actual), element: elementOf(actual), ...(nothing && { nothing }) });
                }
                catch (error) {
                    return refused(error);
                }
            };
        },
    });
}
function told(from) {
    return new Proxy(from, {
        apply: (target, self, args) => matchersOf(Reflect.apply(target, self, args), args[0]),
        get(target, name, receiver) {
            const value = Reflect.get(target, name, receiver);
            if (name === "soft")
                return told(value);
            if (name === "configure" || name === "extend")
                return (...args) => told(value(...args));
            // What it polls is a function, which is fine to compare.
            if (name === "poll")
                return (...args) => matchersOf(value(...args), undefined);
            return value;
        },
    });
}
export const expect = told(playwrights);
/**
 * A page object often takes `expect` from Playwright itself. The versions that keep their comparisons
 * where they can be reached tell it here; the later ones tell it when the comparison is over (see `watch`).
 */
const shared = globalThis[Symbol.for("$$jest-matchers-object")]?.matchers;
for (const [name, compare] of Object.entries(shared ?? {})) {
    if (!comparing.test(name) || typeof compare !== "function")
        continue;
    shared[name] = Object.assign(function (...args) {
        const nothing = this?.promise ? undefined : hollow(args[0]);
        if (nothing)
            comparedNothing(nothing);
        return compare.apply(this, args);
    }, compare);
}
