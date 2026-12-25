import { describe, expect, it } from "vitest";
import { hiddenDifference, thingOf, whyOf } from "../src/why";

/** The messages are Playwright's own, copied from real failures (1.59 to 1.66). */
const say = (message: string): string => whyOf(new Error(message)).sentence;

describe("why something failed, in one sentence", () => {
  it("says what was expected and what was seen", () => {
    expect(say(`\u001b[2mexpect(\u001b[22m\u001b[31mlocator\u001b[39m\u001b[2m).\u001b[22mtoHaveText\u001b[2m(\u001b[22m\u001b[32mexpected\u001b[39m\u001b[2m)\u001b[22m failed\n\nLocator:  locator('#plan')\nExpected: \u001b[32m"Pro"\u001b[39m\nReceived: \u001b[31m"Free"\u001b[39m\nTimeout:  5000ms\n`)).toBe(
      'Expected “#plan” to say "Pro". Saw "Free".',
    );
    expect(say("expect(received).toBe(expected) // Object.is equality\n\nExpected: 4\nReceived: 3")).toBe("Expected the value to be 4. Saw 3.");
    expect(say("expect(locator).toHaveCount(expected) failed\n\nLocator:  locator('p')\nExpected: 2\nReceived: 1\nTimeout:  200ms")).toBe("Expected “p” to appear this many times: 2. Saw 1.");
  });
  it("tells a missing element from a hidden one", () => {
    const missing = "expect(locator).toBeVisible() failed\n\nLocator: getByRole('heading', { name: 'It\\'s' })\nExpected: visible\nTimeout: 5000ms\nError: element(s) not found";
    expect(say(missing)).toBe("Expected the heading “It's” to be visible. It was not on the page in 5 s.");
    expect(say("expect(locator).toBeVisible() failed\n\nLocator:  locator('p')\nExpected: visible\nReceived: hidden\nTimeout:  5000ms")).toBe("Expected “p” to be visible. It was not in 5 s.");
    expect(say("expect(locator).not.toBeVisible() failed\n\nLocator:  locator('p')\nExpected: not visible\nReceived: visible\nTimeout:  200ms")).toBe("Expected “p” not to be visible. It was.");
  });
  it("shows the first line that differs in two objects", () => {
    expect(say('expect(received).toEqual(expected) // deep equality\n\n- Expected  - 1\n+ Received  + 1\n\n  Object {\n-   "a": 2,\n+   "a": 1,\n  }')).toBe('Expected "a": 2. Saw "a": 1.');
  });
  it("says why an action could not be done", () => {
    const start = "locator.click: Timeout 10000ms exceeded.\nCall log:\n  - waiting for getByRole('button', { name: 'Go' })\n";
    expect(say(start)).toBe("Could not press the button “Go”: it did not appear in 10 s.");
    expect(say(`${start}    - locator resolved to <button disabled>Go</button>\n      - element is not enabled\n`)).toBe("Could not press the button “Go”: it was there, but switched off for 10 s.");
    expect(say(`${start}    - locator resolved to <button>Go</button>\n      - <div class="veil"></div> intercepts pointer events\n`)).toBe("Could not press the button “Go”: something else covered it for 10 s.");
  });
  it("reads waits, pages that don't open, and the test's own limit", () => {
    expect(say('page.waitForResponse: Timeout 10ms exceeded while waiting for event "response"')).toBe("Waited 10 ms for a response that never came.");
    expect(say("page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:1/x")).toBe("The page did not open: nothing answers there.");
    expect(say("\u001b[31mTest timeout of 1500ms exceeded.\u001b[39m")).toBe("The proof ran out of time (1.5 s).");
  });
  it("keeps anything else as it was said, without the terminal's colours", () => {
    expect(whyOf(new Error("\u001b[31mthe order has no lines\u001b[39m\nmore"))).toEqual({ sentence: "The order has no lines", full: "the order has no lines\nmore" });
    expect(whyOf("plain text").sentence).toBe("Plain text");
    expect(whyOf(undefined).sentence).toBe("Undefined");
  });
  it("names a difference nobody can see", () => {
    expect(hiddenDifference('"10 €"', '"10\u00a0€"')).toBe("They look the same, but after “10” there should be a space and there is a no-break space.");
    expect(hiddenDifference('"Ada"', '"Ada\u200b"')).toContain("zero-width space");
    expect(hiddenDifference('"Ada"', '"Eve"')).toBeUndefined();
    expect(say('expect(received).toBe(expected) // Object.is equality\n\nExpected: "10 €"\nReceived: "10\u00a0€"')).toContain("there is a no-break space");
  });
  it("says when too many elements fit, or a selector can't be read", () => {
    const many = "strict mode violation: getByRole('button', { name: 'Pay' }) resolved to 2 elements:\n    1) <button>Pay</button>";
    const said = "2 elements on the page fit the button “Pay”, and the test has to mean one of them.";
    expect(say(`expect(locator).toBeVisible() failed\n\nLocator: getByRole('button', { name: 'Pay' })\nExpected: visible\nError: ${many}`)).toBe(said);
    expect(say(`locator.click: Error: ${many}\n\nCall log:\n  - waiting for getByRole('button', { name: 'Pay' })`)).toBe(said);
    expect(say('expect(locator).toBeVisible() failed\n\nLocator: div[[\nExpected: visible\nError: Unexpected token "" while parsing css selector "div[[". Did you mean to CSS.escape it?')).toBe("The browser can't read the selector div[[.");
  });
  it("puts plain comparisons in words, after the test's own", () => {
    expect(say("The total\n\nexpect(received).toBe(expected) // Object.is equality\n\nExpected: 42\nReceived: 41")).toBe("The total: Expected the value to be 42. Saw 41.");
    expect(say("expect(received).toBeTruthy()\n\nReceived: 0")).toBe("Expected the value to be something true. Saw 0.");
    expect(say("expect(received).toContain(expected) // indexOf\n\nExpected value: 3\nReceived array: [1, 2]")).toBe("Expected the value to contain 3. Saw [1, 2].");
    expect(say("expect(response).toBeOK() failed\n\nCall log:\n  - → GET http://a.test/z\n  - ← 500 Internal Server Error\n")).toBe("Expected the answer to be a success. It was 500 Internal Server Error.");
  });
  it("leaves an unusual locator as it is written", () => {
    expect(thingOf("getByRole('row').filter({ hasText: 'Ada' })")).toBe("getByRole('row').filter({ hasText: 'Ada' })");
    expect(thingOf("getByLabel('E-mail')")).toBe("the field “E-mail”");
  });
});
