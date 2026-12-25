import type { Why } from "./types.js";

/** Turns an error's text into one plain sentence, and keeps the whole of it for whoever wants it. */

// eslint-disable-next-line no-control-regex
const colours = /\u001b\[[0-9;]*[A-Za-z]/g;

export function plain(text: string): string {
  return text.replace(colours, "");
}

function cut(text: string, length = 160): string {
  const line: string = text.replace(/\s+/g, " ").trim();
  return line.length > length ? `${line.slice(0, length - 1)}…` : line;
}

function unquoted(js: string): string {
  return js.replace(/\\(['"\\])/g, "$1");
}

const roles: Record<string, string> = { textbox: "field", heading: "heading", img: "picture", link: "link", button: "button" };

/** `getByRole('button', { name: 'Save' })` → `the button “Save”`. Anything unusual stays as it is written. */
export function thingOf(locator: string): string {
  const text: string = locator.trim();
  const string = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")`;
  const whole = (pattern: string): RegExpExecArray | null => new RegExp(`^${pattern}$`).exec(text);
  const said = (match: RegExpExecArray, from: number): string => unquoted(match[from] ?? match[from + 1] ?? "");

  const named = whole(String.raw`getByRole\(${string}, \{ name: ${string}(?:, exact: true)? \}\)`);
  if (named) return `the ${roles[said(named, 1)] ?? said(named, 1)} “${said(named, 3)}”`;
  const role = whole(String.raw`getByRole\(${string}\)`);
  if (role) return `the ${roles[said(role, 1)] ?? said(role, 1)}`;
  for (const [method, noun] of [
    ["getByText", "the text"],
    ["getByLabel", "the field"],
    ["getByPlaceholder", "the field"],
    ["getByAltText", "the picture"],
    ["getByTitle", "the element titled"],
    ["getByTestId", "the element"],
  ] as const) {
    const match = whole(String.raw`${method}\(${string}(?:, \{ exact: true \})?\)`);
    if (match) return `${noun} “${said(match, 1)}”`;
  }
  const css = whole(String.raw`locator\(${string}\)`);
  if (css) return `“${said(css, 1)}”`;
  return text;
}

const acts: Record<string, string> = {
  click: "press", dblclick: "double-click", tap: "tap", fill: "fill in", check: "tick", uncheck: "untick", hover: "point at",
  press: "press a key in", pressSequentially: "type in", type: "type in", selectOption: "choose from", setInputFiles: "add a file to",
  setChecked: "tick", dragTo: "drag", focus: "focus", clear: "clear", waitFor: "wait for", scrollIntoViewIfNeeded: "scroll to",
};

function time(milliseconds: number): string {
  if (milliseconds < 1000) return `${milliseconds} ms`;
  const seconds: number = milliseconds / 1000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} s`;
}

function line(text: string, label: string): string | undefined {
  return new RegExp(`^\\s*${label}:[ \\t]*(.+)$`, "m").exec(text)?.[1]?.trim();
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Why an action or a wait on something could not be done, from Playwright's own log of trying. */
function stuck(message: string, limit: string): string {
  return `${obstacleOf(message)} ${/locator resolved to|element is|element was/.test(message) ? "for" : "in"} ${limit}`;
}

function obstacleOf(message: string): string {
  if (!/locator resolved to|element is|element was/.test(message)) return "it did not appear";
  const covered = /<([a-z][\w-]*)[^>]*>[^\n]*intercepts pointer events/.exec(message);
  if (covered) return "something else covered it";
  const reasons: string[] = [...message.matchAll(/element is not (enabled|visible|stable|editable)|element is (outside of the viewport)/g)].map((match) => match[1] ?? match[2] ?? "");
  const last: string | undefined = reasons.at(-1);
  if (last === "enabled") return "it was there, but switched off";
  if (last === "visible") return "it was there, but not visible";
  if (last === "stable") return "it kept moving";
  if (last === "editable") return "it was there, but read-only";
  if (last) return "it was outside the window";
  return "it was there, but could not be used";
}

function actionOf(message: string): string | undefined {
  const failed = /(?:locator|page|frame|elementHandle)\.(\w+): (?:Test timeout|Timeout) (?:of )?(\d+)ms exceeded/.exec(message);
  if (!failed) return undefined;
  const [, method = "", limit = "0"] = failed;
  const target: string | undefined = /waiting for (get[A-Z]\w+\(.*\)|locator\(.*\)|frameLocator\(.*\)[^\n]*)(?: to be \w+)?$/m.exec(message)?.[1];
  const event: string | undefined = /while waiting for event "([^"]+)"/.exec(message)?.[1];
  if (event) return `Waited ${time(Number(limit))} for a ${event} that never came.`;
  if (method === "waitForURL") return `Waited ${time(Number(limit))} for an address that never came.`;
  if (method === "goto") return `The page did not load in ${time(Number(limit))}.`;
  if (!target) return undefined;
  const state: string | undefined = method === "waitFor" ? / to be (visible|hidden|attached|detached)$/m.exec(message)?.[1] : undefined;
  const within: string = time(Number(limit));
  if (state === "hidden" || state === "detached") return `Waited ${within} for ${thingOf(target)} to go away. It was still there.`;
  if (state !== undefined) return `Waited ${within} for ${thingOf(target)}: ${obstacleOf(message)}.`;
  const reads: boolean = /^(innerText|textContent|innerHTML|inputValue|getAttribute|allInnerTexts|allTextContents|evaluate|evaluateAll|boundingBox|is[A-Z]\w+)$/.test(method);
  return `Could not ${reads ? "read" : acts[method] ?? method} ${thingOf(target)}: ${stuck(message, time(Number(limit)))}.`;
}

const unseen: Record<string, string> = {
  "\u00a0": "a no-break space", "\u200b": "a zero-width space", "\u200c": "a zero-width non-joiner", "\u200d": "a zero-width joiner", "\ufeff": "a byte-order mark",
  "\u00ad": "a soft hyphen", "\u202f": "a narrow no-break space", "\u2009": "a thin space", "\u200e": "a left-to-right mark", "\u200f": "a right-to-left mark",
  "\t": "a tab", "\n": "a line break", "\r": "a carriage return", " ": "a space",
};

/** Two texts that look the same but aren't: the first place they part, by name. */
export function hiddenDifference(expected: string, seen: string): string | undefined {
  // Tabs and line breaks are printed as \t and \n inside quotes.
  const raw = (text: string): string => text.replace(/\\([tnr])/g, (_, letter: string) => ({ t: "\t", n: "\n", r: "\r" })[letter] as string);
  const looks = (text: string): string => text.replace(/[\u200b-\u200f\ufeff\u00ad]/g, "").replace(/\s+/g, " ").replace(/^"\s+|\s+"$/g, '"').trim();
  const [a, b] = [raw(expected), raw(seen)];
  if (a === b || looks(a) !== looks(b)) return undefined;
  let at = 0;
  while (a[at] === b[at]) at += 1;
  const name = (text: string): string => unseen[text[at] ?? ""] ?? "nothing";
  const before: string = a.slice(Math.max(0, at - 12), at).replace(/^"/, "").trim();
  return `They look the same, but ${before ? `after “${before}”` : "at the start"} there should be ${name(a)} and there is ${name(b)}.`;
}

type Compared = Pick<Why, "sentence" | "expected" | "seen">;

/** What could not even be looked for: too many elements fit, or the selector can't be read. */
function unclearOf(message: string): Compared | undefined {
  const many = /strict mode violation: (.+) resolved to (\d+) elements/.exec(message);
  if (many) return { sentence: `${many[2]} elements on the page fit ${thingOf(many[1] ?? "")}, and the test has to mean one of them.` };
  const unread = /while parsing (?:css )?selector "(.+?)"\./.exec(message);
  if (unread) return { sentence: `The browser can't read the selector ${cut(unread[1] ?? "", 80)}.` };
  return undefined;
}

/** What the test itself wrote to be said when this fails: `expect(total, "The total")`. */
function ownWords(message: string): string {
  const before: string = message.slice(0, Math.max(0, message.search(/expect(?:\.soft)?\(/))).replace(/^Error:\s*/, "").trim();
  return before === "" ? "" : `${cut(before, 100).replace(/[.:]$/, "")}: `;
}

const plainly: Record<string, string> = {
  toBeTruthy: "something true", toBeFalsy: "something false or empty", toBeNull: "null", toBeDefined: "something", toBeUndefined: "nothing", toBeNaN: "not a number",
};

/** What an assertion compared, in words. */
function assertionOf(message: string): Compared | undefined {
  const called = /expect(?:\.soft)?\((\w*)\)(\.(?:resolves|rejects))?(\.not)?\.(\w+)\(/.exec(message);
  if (!called) return undefined;
  const [, , , not = "", matcher = ""] = called;
  if (matcher === "toBeOK") {
    const [, status] = /←\s*(\d{3}[^\n]*)/.exec(message) ?? [];
    if (status) return { sentence: `Expected the answer ${not ? "not " : ""}to be a success. It was ${cut(status, 80)}.`, expected: not ? "no success" : "a success (200 to 299)", seen: cut(status) };
  }
  if (matcher === "toHaveProperty") {
    const path: string = line(message, "Expected path") ?? "";
    const wanted: string | undefined = line(message, "Expected value");
    const got: string | undefined = line(message, "Received value");
    const about = `Expected the property ${path.replace(/^"|"$/g, "") || "it asks for"} ${not ? "not " : ""}to be `;
    if (wanted !== undefined) return { sentence: `${about}${cut(wanted.replace(/^not /, ""), 90)}. ${got === undefined ? "There is no such property" : `Saw ${cut(got, 90)}`}.`, expected: cut(wanted), ...(got !== undefined && { seen: cut(got) }) };
    return { sentence: `${about}there. It was${not ? "" : " not"}.` };
  }
  const target: string | undefined = line(message, "Locator");
  const thing: string = target ? thingOf(target) : "the value";
  const missing: boolean = /element\(s\) not found/.test(message);
  const expected: string | undefined = line(message, "Expected(?: \\w+)?");
  const seen: string | undefined = missing ? undefined : line(message, "Received(?: \\w+)?");
  const limit: string | undefined = /^\s*(?:- )?Timeout:?\s+(\d+)ms/m.exec(message)?.[1];
  const within: string = limit && Number(limit) >= 1000 ? ` in ${time(Number(limit))}` : "";

  const states: Record<string, string> = {
    toBeVisible: "be visible", toBeHidden: "be hidden", toBeEnabled: "be switched on", toBeDisabled: "be switched off", toBeChecked: "be ticked",
    toBeEditable: "be editable", toBeEmpty: "be empty", toBeFocused: "have the focus", toBeAttached: "be on the page", toBeInViewport: "be in the window",
  };
  const state: string | undefined = states[matcher];
  if (state) {
    const wanted = `Expected ${thing} ${not ? "not " : ""}to ${state}`;
    return {
      sentence: missing ? `${wanted}. It was not on the page${within}.` : `${wanted}. It ${not ? "was" : "was not"}${within}.`,
      expected: `${not ? "not " : ""}${state.replace(/^be /, "")}`,
      seen: missing ? "not on the page" : (seen ?? "").replace(/^<|>$/g, ""),
    };
  }
  if (plainly[matcher] !== undefined && seen !== undefined) {
    return { sentence: `Expected ${thing} ${not ? "not " : ""}to be ${plainly[matcher]}. Saw ${cut(seen, 90)}.`, expected: `${not ? "not " : ""}${plainly[matcher]}`, seen: cut(seen) };
  }
  if (expected === undefined) {
    if (/toPass/.test(matcher)) return { sentence: "It never held." };
    // A comparison printed line by line: the first line that differs says the most.
    const lines = (sign: string): string[] => [...message.matchAll(new RegExp(`^\\${sign}\\s+(?!(?:Expected|Received)\\s+[-+]\\s*\\d)(.+?),?$`, "gm"))].map((each) => each[1]!);
    const [wants, gets] = [lines("-"), lines("+")];
    // The same line in both is one that moved.
    const wanted: string | undefined = wants.find((each) => !gets.includes(each)) ?? (gets.every((each) => wants.includes(each)) ? undefined : wants[0]);
    const got: string | undefined = gets.find((each) => !wants.includes(each));
    if (!wanted && !got && wants.length > 0) return { sentence: `Everything expected is there, but in another order. The first one out of place is ${cut(wants[0]!, 80)}.` };
    if (!wanted && !got) return undefined;
    return {
      sentence: `Expected ${cut(wanted ?? "nothing more", 80)}. Saw ${cut(got ?? "nothing there", 80)}.`,
      ...(wanted && { expected: cut(wanted) }),
      ...(got && { seen: cut(got) }),
    };
  }
  const about: Record<string, string> = {
    toHaveText: "say", toContainText: "contain", toHaveValue: "hold", toHaveCount: "appear this many times:", toHaveURL: "be", toHaveTitle: "be",
    toContain: "contain", toContainEqual: "contain", toHaveLength: "have the length", toHaveAttribute: "have the attribute as", toHaveClass: "have the class", toHaveCSS: "have the style as", toHaveId: "have the id",
    toHaveProperty: "have the property",
  };
  const subject: string = matcher === "toHaveURL" ? "the address" : matcher === "toHaveTitle" ? "the title" : thing;
  const verb: string = about[matcher] ?? (target ? "match" : "be");
  const hidden: string | undefined = seen === undefined || not ? undefined : hiddenDifference(expected, seen);
  return {
    sentence: `Expected ${subject} ${not ? "not " : ""}to ${verb} ${cut(expected.replace(/^not /, ""), 90)}. ${missing ? `It was not on the page${within}` : seen === undefined ? "It did" + (not ? "" : " not") : `Saw ${cut(seen, 90)}`}.${hidden ? ` ${hidden}` : ""}`,
    expected: cut(expected),
    seen: missing ? "not on the page" : seen === undefined ? undefined : cut(seen),
  } as Pick<Why, "sentence" | "expected" | "seen">;
}

function firstLine(text: string): string {
  return text.split("\n").find((each) => each.trim() !== "")?.trim() ?? "It failed without a message.";
}

export function whyOf(error: unknown): Why {
  const raw: string = error instanceof Error ? error.message : typeof error === "object" && error !== null && "message" in error ? String((error as { message: unknown }).message) : String(error);
  const full: string = plain(raw).trim();
  // The tool's own first line says it already.
  if (/^(Error: )?Signing in "/.test(full)) return { sentence: firstLine(full).replace(/^Error: /, ""), full };
  const network = /net::(ERR_\w+)(?: at (\S+))?/.exec(full);
  const networks: Record<string, string> = {
    ERR_CONNECTION_REFUSED: "nothing answers there", ERR_NAME_NOT_RESOLVED: "there is no such address", ERR_INTERNET_DISCONNECTED: "there is no network",
    ERR_CERT_AUTHORITY_INVALID: "its certificate is not trusted", ERR_CONNECTION_RESET: "the connection was cut",
  };
  if (network) return { sentence: `The page did not open: ${networks[network[1] as string] ?? network[1]}.`, full };
  const timeout = /^(?:Error: )?Test timeout of (\d+)ms exceeded\.?/.exec(full);
  const action: string | undefined = actionOf(full) ?? unclearOf(full)?.sentence;
  if (timeout && !action) return { sentence: `The proof ran out of time (${time(Number(timeout[1]))}).`, full };
  if (action) return { sentence: action, full };
  if (/Target (page|crashed|closed)|Page crashed|has been closed/i.test(firstLine(full))) {
    return { sentence: /crash/i.test(firstLine(full)) ? "The page crashed." : "The page or the browser closed before it was done.", full };
  }
  const unclear: Compared | undefined = unclearOf(full);
  const asserted: Compared | undefined = unclear ?? assertionOf(full);
  if (asserted && !unclear) asserted.sentence = `${ownWords(full)}${asserted.sentence}`;
  if (asserted) return { ...Object.fromEntries(Object.entries(asserted).filter(([, value]) => value !== undefined)), full } as Why;
  const first: string = firstLine(full).replace(/^Error: /, "");
  // A name from the code keeps its own letters.
  return { sentence: /^[\w$]+\./.test(first) ? cut(first, 200) : capital(cut(first, 200)), full };
}
