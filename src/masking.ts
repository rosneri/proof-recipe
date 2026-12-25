import type { Browser, BrowserContext, Page } from "@playwright/test";
import { hideable, type Secret } from "./hidden.js";

/**
 * Hides what must not be seen on the live page, so it is in no recording, picture or saved page.
 *
 * It changes how the page looks and nothing else: no element, attribute or size changes, a hidden
 * field can still be filled and a hidden button clicked. The styles are the page's own only in
 * name (an adopted style sheet), are there before anything is drawn, and reach into frames, popups
 * and shadow roots. Values inside a text are covered with the browser's highlights.
 *
 * Anything typed into a password field counts as masked, also after "Show password".
 */

/** An element, by CSS selector, or a value wherever it is shown. `name` is what a reader sees instead. */
export type Mask = string | { selector: string; name?: string } | { value: string; name: string };

interface Rule {
  name: string;
  selector?: string;
  value?: string;
}

/** What a masked place looks like, on the page and in a saved one. */
export const covered = "#9aa0a8";

/** The global through which a page tells what it found. Taken off the page before its scripts run. */
const teller = "__proofMasks";

/** Where the page keeps its masks, for the capture to read. */
export const masksOnPage = "proof-recipe.masks";

/** Runs in every document before its own scripts. Kept as a string so it needs no bundling. */
export const inEveryPage = `(({ selectors, values, covered, teller, key }) => {
  const hideable = ${hideable.toString()};
  const known = window[Symbol.for(key)];
  if (known && known.on === document) { known.more({ selectors, values }); return; }
  // A frame's first page can hand its window on to the next one.
  const tell = window[teller] || (known && known.tell);
  if (tell) { try { delete window[teller]; } catch {} }
  const said = new Set();
  /** Tells the runner something once. */
  const say = (what) => {
    const text = JSON.stringify(what);
    if (said.has(text)) return;
    said.add(text);
    try { return tell && tell(what); } catch {}
  };

  const passwords = "input[type=password i]";
  /** Fields that held a password once, or hold a value to hide. */
  const secretFields = new Set();
  const plainText = "input:not([type]), input:is([type=''], [type=text i], [type=password i], [type=email i], [type=number i], [type=search i], [type=tel i], [type=url i], [type=date i], [type=time i], [type=datetime-local i], [type=month i], [type=week i], [type=button i], [type=submit i], [type=reset i])";
  const drawn = "img, picture, svg, canvas, video, audio, iframe, frame, object, embed, progress, meter, math, map, input:not(" + plainText + ")";
  const box = "--proof-masked: 1 !important; background: " + covered + " !important; -webkit-text-fill-color: transparent !important; -webkit-text-stroke: 0 !important; text-shadow: none !important; text-decoration-color: transparent !important; text-emphasis-color: transparent !important; caret-color: transparent !important; border-image: none !important;";
  const rulesFor = (selector) =>
    ":is(" + selector + ") {" + box + "}\\n" +
    ":is(" + selector + "):is(" + drawn + ") { opacity: 0 !important }\\n" +
    ":is(" + selector + ")::marker { color: transparent !important; content: '' !important }\\n" +
    ":is(" + selector + ")::placeholder { -webkit-text-fill-color: transparent !important; color: transparent !important }\\n";
  // The property is inherited, also into closed shadow roots, where the selector can't look.
  const within = "@container style(--proof-masked: 1) { *, *::before, *::after { opacity: 0 !important } }\\n";
  const inText = "::highlight(proof-masked) { color: transparent; -webkit-text-fill-color: transparent; background-color: " + covered + "; text-shadow: none; text-decoration-color: transparent }\\n";

  /** The browser's own functions, before any mask was put on. */
  const own = known ? known.own : {
    attachShadow: Element.prototype.attachShadow,
    sheets: [Document.prototype, ShadowRoot.prototype].map((proto) => [proto, Object.getOwnPropertyDescriptor(proto, "adoptedStyleSheets")]),
    nextFrame: window.requestAnimationFrame.bind(window),
  };
  const sheets = new Set();
  const roots = new Set();
  let active = false;
  let sheet;
  let fieldSheet;
  let highlight;

  const setSheets = (root, all) => {
    own.sheets[root instanceof Document ? 0 : 1][1].set.call(root, [...all].filter((each) => !sheets.has(each)).concat([...sheets]));
  };
  function dress(root) {
    const on = [...root.adoptedStyleSheets];
    if (![...sheets].every((each) => on.includes(each))) setSheets(root, on);
  }
  function join(root) {
    if (roots.has(root)) return;
    roots.add(root);
    dress(root);
    watcher.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["type"], attributeOldValue: true });
  }
  /** Open shadow roots that the page's HTML brought along, or that were there before the masks. */
  function joinWithin(node) {
    if (node.nodeType !== 1) return;
    if (node.shadowRoot) { join(node.shadowRoot); for (const child of node.shadowRoot.children) joinWithin(child); }
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT);
    for (let el = walk.nextNode(); el; el = walk.nextNode()) if (el.shadowRoot && !roots.has(el.shadowRoot)) { join(el.shadowRoot); for (const child of el.shadowRoot.children) joinWithin(child); }
  }

  function activate() {
    if (active || (selectors.length === 0 && values.length === 0 && secretFields.size === 0)) return;
    active = true;
    sheet = new CSSStyleSheet();
    fieldSheet = new CSSStyleSheet();
    sheets.add(sheet).add(fieldSheet);
    highlight = new Highlight();
    highlight.priority = 1e9;
    for (const [proto, before] of own.sheets) Object.defineProperty(proto, "adoptedStyleSheets", { ...before, set(all) { setSheets(this, all); } });
    Element.prototype.attachShadow = function (...given) {
      const root = own.attachShadow.apply(this, given);
      join(root);
      return root;
    };
    style();
    join(document);
    if (document.documentElement) joinWithin(document.documentElement);
    everyFrame();
  }
  function style() {
    sheet.replaceSync(selectors.map(({ selector }) => rulesFor(selector)).join("") + within + inText);
  }

  /** The texts of a root as one, so a value that is split over elements is found too. */
  function textsOf(root) {
    const nodes = [];
    let whole = "";
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const parent = node.parentNode && node.parentNode.localName;
      if (parent === "script" || parent === "style" || parent === "noscript") continue;
      nodes.push({ node, from: whole.length });
      whole += node.data;
    }
    return { nodes, whole };
  }
  /** Where the values stand: for each text node, the parts of it to hide. */
  function placesIn(root) {
    const found = new Map();
    const wanted = used();
    if (wanted.length === 0) return found;
    const { nodes, whole } = textsOf(root);
    for (const { value, name } of wanted) {
      for (let at = whole.indexOf(value); at !== -1; at = whole.indexOf(value, at + value.length)) {
        say({ matched: name });
        const end = at + value.length;
        let low = 0, high = nodes.length - 1;
        while (low < high) { const mid = (low + high + 1) >> 1; if (nodes[mid].from <= at) low = mid; else high = mid - 1; }
        for (let i = low; i < nodes.length && nodes[i].from < end; i += 1) {
          const { node, from } = nodes[i];
          const part = [Math.max(0, at - from), Math.min(node.length, end - from)];
          if (part[1] > part[0]) found.set(node, [...(found.get(node) || []), part]);
        }
      }
    }
    return found;
  }
  function cover() {
    highlight.clear();
    for (const root of roots) for (const [node, parts] of placesIn(root)) for (const [from, to] of parts) {
      const range = new Range();
      range.setStart(node, from);
      range.setEnd(node, to);
      highlight.add(range);
    }
    if (CSS.highlights.get("proof-masked") !== highlight) CSS.highlights.set("proof-masked", highlight);
  }

  const readOf = (el) => el.localName === "select" ? [...el.selectedOptions].map((each) => each.textContent).join(" ") : el.value || el.placeholder || "";
  const holds = (text) => used().find(({ value }) => text.includes(value));
  /** Where an element stands, in words the style sheet understands, without marking the element. */
  function pathOf(el) {
    const parts = [];
    for (let at = el; at; at = at.parentElement) {
      const above = at.parentNode;
      if (!above) return undefined;
      if (at === document.documentElement) { parts.unshift("html"); break; }
      parts.unshift(":nth-child(" + (1 + [...above.children].indexOf(at)) + ")");
      if (above instanceof ShadowRoot) { parts[0] = ":not(* > *)" + parts[0]; break; }
    }
    return parts.join(" > ");
  }
  /** A password field shows dots by itself. */
  const hidesField = (el) => el.type !== "password" && (secretFields.has(el) || Boolean(holds(readOf(el))));
  let fieldRules = "";
  function coverFields() {
    let rules = "";
    for (const root of roots) for (const el of root.querySelectorAll("input, textarea, select")) {
      if (!hidesField(el)) continue;
      const held = holds(readOf(el));
      if (held) say({ matched: held.name });
      const path = pathOf(el);
      if (path) rules += rulesFor(path);
    }
    if (rules !== fieldRules) { fieldRules = rules; fieldSheet.replaceSync(rules); }
  }

  const shownByMasked = new Set();
  /** What the masked elements say, so it can be kept out of the texts too. */
  function read() {
    for (const { selector, name } of selectors) for (const root of roots) for (const el of root.querySelectorAll(selector)) {
      say({ matched: name });
      const inside = [el, ...el.querySelectorAll("input, textarea")].flatMap((each) => /^(input|textarea)$/.test(each.localName) && !/^(checkbox|radio|hidden)$/.test(each.type) ? [each.value] : []);
      const texts = textsOf(el.shadowRoot || el).nodes.map(({ node }) => node.data.trim());
      const drawnBy = ["::before", "::after"].flatMap((part) => (/^"(.*)"$/.exec(getComputedStyle(el, part).content) || []).slice(1));
      for (const value of [el.textContent.trim(), ...texts, ...inside, ...drawnBy]) {
        if (!value || value.length > 2000) continue;
        if (hideable(value)) shownByMasked.add(value);
        say({ value, name });
      }
    }
  }

  const named = (el) => {
    const label = (el.labels && el.labels[0] && el.labels[0].textContent) || el.getAttribute("aria-label") || el.placeholder || el.name || "";
    return label.trim().replace(/\\s+/g, " ").slice(0, 40);
  };
  let fields = 0;
  const ids = new WeakMap();
  /** A field that holds a password: whatever is in it is hidden from now on, wherever it is shown. */
  function password(el) {
    secretFields.add(el);
    if (!ids.has(el)) ids.set(el, (fields += 1));
    if (!el.value) return;
    const name = named(el) ? 'password field "' + named(el) + '"' : "password field";
    say({ typed: el.value, name, field: location.href + " " + ids.get(el) });
    const own = values.find((each) => each.field === el);
    if (own && el.value.startsWith(own.value)) own.value = el.value;
    else if (!values.some((each) => each.value === el.value)) values.push({ value: el.value, name, field: el });
    activate();
  }
  /** A password that is a common word would cover that word all over the page. One you name is covered as it is. */
  function used() { return values.filter((each) => !each.field || hideable(each.value)); }

  function look() {
    if (!active) return;
    for (const root of roots) dress(root);
    cover();
    coverFields();
    read();
  }
  /** A field can be filled by a script without a word, so fields are looked at before every frame. */
  function everyFrame() {
    for (const el of secretFields) if (el.isConnected && el.type === "password") password(el);
    dress(document);
    coverFields();
    own.nextFrame(everyFrame);
  }

  const watcher = new MutationObserver((records) => {
    let changed = false;
    for (const { type, target, addedNodes, oldValue } of records) {
      if (type === "attributes") {
        if (target.localName === "input" && (/^password$/i.test(oldValue || "") || target.type === "password")) password(target);
      } else {
        changed = true;
        if (target === document) listen();
        if (active) for (const node of addedNodes) joinWithin(node);
      }
    }
    if (changed || active) look();
  });
  watcher.observe(document, { childList: true, attributes: true, attributeFilter: ["type"], attributeOldValue: true, subtree: true });
  const typed = (event) => {
    const el = event.composedPath()[0];
    if (el && el.localName === "input" && (el.type === "password" || secretFields.has(el))) password(el);
    if (active) { coverFields(); read(); }
  };
  /** A page written anew (\`document.open\`) loses its listeners, so they are put on again. */
  function listen() {
    for (const type of ["input", "change"]) window.addEventListener(type, typed, { capture: true, passive: true });
  }
  listen();

  function more(next) {
    let fresh = false;
    for (const each of next.selectors) if (!selectors.some((one) => one.selector === each.selector)) { selectors.push(each); fresh = true; }
    for (const each of next.values) if (!values.some((one) => one.value === each.value)) { values.push(each); fresh = true; }
    if (!fresh) return;
    if (active) style();
    activate();
    look();
  }

  Object.defineProperty(window, Symbol.for(key), {
    configurable: true,
    value: {
      on: document,
      tell,
      own,
      more,
      look,
      /** For the capture: whether an element is hidden, which parts of a text are, and which sheets aren't the page's. */
      hides(el) {
        if (/^(input|textarea|select)$/.test(el.localName) && hidesField(el)) return true;
        return selectors.some(({ selector }) => el.matches(selector));
      },
      places: placesIn,
      values: () => [...used().map((each) => each.value), ...shownByMasked],
      sheets,
    },
  });
  activate();
  const answer = say({ ask: true });
  if (answer && answer.then) answer.then((known) => known && more({ selectors: [], values: known }), () => undefined);
})`;

/** What a page tells. */
interface Told {
  ask?: true;
  matched?: string;
  value?: string;
  typed?: string;
  field?: string;
  name?: string;
}

function ruleOf(mask: unknown): Rule {
  if (typeof mask === "string") return { name: mask, selector: mask };
  if (mask !== null && typeof mask === "object") {
    const { selector, value, name } = mask as { selector?: unknown; value?: unknown; name?: unknown };
    if (typeof selector === "string" && value === undefined) return { name: typeof name === "string" && name !== "" ? name : selector, selector };
    if (selector === undefined && typeof name === "string" && name !== "") {
      if (typeof value === "string" && value.trim() !== "") return { name, value: value.trim() };
      throw new Error(`The mask "${name}" has no value to hide. If it comes from the environment, the variable is not set.`);
    }
  }
  throw new Error('A mask is a CSS selector, { selector: ".code", name: "recovery code" }, or { value: "…", name: "API key" }.');
}

/** Selectors already tried by this worker. */
const tried = new Map<string, string | undefined>();

/** Asks a real browser, because only it knows what it can read. */
async function wrongSelector(browser: Browser, selectors: string[]): Promise<string | undefined> {
  const unknown: string[] = selectors.filter((each) => !tried.has(each));
  if (unknown.length > 0) {
    const page: Page = await browser.newPage();
    try {
      const wrong: string[] = await page.evaluate(
        (all) =>
          all.filter((each) => {
            // The browser closes a bracket that was left open, but not when a rule goes on after it.
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(`:is(${each}) { color: red } .after { color: red }`);
            const [rule] = sheet.cssRules;
            return sheet.cssRules.length !== 2 || !(rule instanceof CSSStyleRule) || rule.selectorText.replace(/\s/g, "").startsWith(":is()");
          }),
        unknown,
      );
      for (const each of unknown) tried.set(each, wrong.includes(each) ? each : undefined);
    } finally {
      await page.context().close();
    }
  }
  return selectors.map((each) => tried.get(each)).find((each) => each !== undefined);
}

/** The masks of one proof, on every page of every actor, and what they found there. */
export class Masks {
  private readonly rules: Rule[];
  /** The latest text of each password field, so a password is not also known by its first letters. */
  private readonly typed = new Map<string, Secret>();
  private readonly found = new Map<string, Secret>();
  readonly matched = new Set<string>();
  /** The contexts someone typed a password in. */
  readonly typedIn = new Set<BrowserContext>();

  constructor(masks: Mask[] = []) {
    if (!Array.isArray(masks)) throw new Error('mask takes a list, such as mask: [".recovery-code"].');
    this.rules = masks.map(ruleOf);
  }

  get names(): string[] {
    return [...new Set(this.rules.map((each) => each.name))];
  }

  /** Every value to keep out of the texts: the ones named, the ones masked elements showed, and typed passwords. */
  get secrets(): Secret[] {
    const named: Secret[] = this.rules.flatMap(({ name, value }) => (value === undefined ? [] : [{ name, value }]));
    return [...named, ...this.typed.values(), ...this.found.values()];
  }

  private get script(): string {
    const selectors = this.rules.flatMap(({ name, selector }) => (selector === undefined ? [] : [{ name, selector }]));
    const values = this.rules.flatMap(({ name, value }) => (value === undefined ? [] : [{ name, value }]));
    return `${inEveryPage}(${JSON.stringify({ selectors, values, covered, teller, key: masksOnPage })})`;
  }

  private heard({ matched, value, typed, field, name = "a masked value" }: Told): void {
    if (matched !== undefined) this.matched.add(matched);
    if (value !== undefined) this.found.set(`${name}\n${value}`, { value, name });
    if (typed === undefined || field === undefined) return;
    const before: Secret | undefined = this.typed.get(field);
    // Another password in the same field is one more to hide.
    if (before && !typed.startsWith(before.value)) this.found.set(`${name}\n${before.value}`, before);
    this.typed.set(field, { value: typed, name });
  }

  /** Puts the masks on every page the context has or will have. Fails when one is written wrong. */
  async onto(context: BrowserContext): Promise<void> {
    const browser: Browser | null = context.browser();
    const selectors: string[] = this.rules.flatMap((each) => each.selector ?? []);
    const wrong: string | undefined = browser ? await wrongSelector(browser, selectors) : undefined;
    if (wrong !== undefined) throw new Error(`The mask ${JSON.stringify(wrong)} is not a CSS selector the browser can read, so nothing would be hidden. Nothing was recorded.`);
    await context.exposeBinding(teller, ({ context: from }, told: Told) => {
      if (told.ask) return [...this.typed.values()].filter((each) => hideable(each.value));
      if (told.typed !== undefined) this.typedIn.add(from);
      this.heard(told);
      return undefined;
    });
    await context.addInitScript({ content: this.script });
    for (const page of context.pages()) await this.now(page);
  }

  /** On a page that was open before the masks were known. */
  async now(page: Page): Promise<void> {
    await Promise.all(page.frames().map((frame) => frame.evaluate(this.script).catch(() => undefined)));
  }
}
