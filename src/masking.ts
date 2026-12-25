import type { Browser, BrowserContext, Frame, Page } from "@playwright/test";
import { hideable, type Secret } from "./hidden.js";
import { unheard } from "./looks.js";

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
  // Its first page's masks end with it. They would act on the next one, whose own do that.
  const home = document;
  const gone = () => document !== home;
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
  const box = "--proof-masked: 1 !important; background: " + covered + " !important; -webkit-text-fill-color: transparent !important; -webkit-text-stroke: 0 !important; text-shadow: none !important; text-decoration-color: transparent !important; text-emphasis-color: transparent !important; caret-color: transparent !important; border-image: none !important; forced-color-adjust: none !important;";
  const selected = "{ color: transparent !important; -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important; background-color: " + covered + " !important; text-shadow: none !important; text-decoration-color: transparent !important }\\n";
  const rulesFor = (selector) =>
    ":is(" + selector + ") {" + box + "}\\n" +
    ":is(" + selector + "):is(" + drawn + ") { opacity: 0 !important }\\n" +
    ":is(" + selector + ")::marker { color: transparent !important; content: '' !important }\\n" +
    ":is(" + selector + ")::placeholder { -webkit-text-fill-color: transparent !important; color: transparent !important }\\n" +
    ":is(" + selector + ")::selection, :is(" + selector + ") *::selection " + selected;
  /** An element with a hidden value in its text: what the highlight on that value can't reach. */
  const aroundText = (path, inPicture) =>
    path + " { text-shadow: none !important; forced-color-adjust: none !important;" + (inPicture ? " fill: transparent !important; stroke: transparent !important;" : "") + " }\\n" + path + "::selection " + selected;
  // The property is inherited, also into closed shadow roots, where the selector can't look.
  const within = "@container style(--proof-masked: 1) { *, *::before, *::after { opacity: 0 !important } *::selection " + selected + "}\\n";
  const inText = "::highlight(proof-masked) { color: transparent; -webkit-text-fill-color: transparent; background-color: " + covered + "; text-shadow: none; text-decoration-color: transparent }\\n";

  /** The browser's own functions, before any mask was put on. */
  const own = known ? known.own : {
    attachShadow: Element.prototype.attachShadow,
    sheets: [Document.prototype, ShadowRoot.prototype].map((proto) => [proto, Object.getOwnPropertyDescriptor(proto, "adoptedStyleSheets")]),
    nextFrame: window.requestAnimationFrame.bind(window),
  };
  const sheets = new Set();
  const roots = new Set();
  /** The lists of style sheets the page has asked for, without the masks. */
  const lists = new WeakMap();
  let active = false;
  let sheet;
  let fieldSheet;
  let highlight;

  const native = (root) => own.sheets[root instanceof Document ? 0 : 1][1];
  const setSheets = (root, all) => native(root).set.call(root, [...all].filter((each) => each && !sheets.has(each)).concat([...sheets]));
  /** The page's own style sheets, in a list it can change, as if the masks were not there. */
  function sheetsOf(root) {
    const real = [...native(root).get.call(root)].filter((each) => !sheets.has(each));
    let kept = lists.get(root);
    if (!kept) {
      const list = [];
      const change = (done) => { if (!kept.filling) setSheets(root, list); return done; };
      kept = { list, shown: new Proxy(list, { set: (to, name, value) => change(Reflect.set(to, name, value)), deleteProperty: (to, name) => Reflect.deleteProperty(to, name) }) };
      lists.set(root, kept);
    }
    kept.filling = true;
    kept.list.splice(0, kept.list.length, ...real);
    kept.filling = false;
    return kept.shown;
  }
  function dress(root) {
    const on = [...native(root).get.call(root)];
    if (![...sheets].every((each) => on.includes(each))) setSheets(root, on);
  }
  /** Shadow roots that were moved into another document are that one's to cover. */
  function letGo() {
    for (const root of [...roots]) {
      if (root === document || root.ownerDocument === document) continue;
      roots.delete(root);
      try { root.ownerDocument.defaultView[Symbol.for(key)].join(root); } catch {}
    }
  }
  function join(root) {
    if (roots.has(root)) return;
    roots.add(root);
    dress(root);
    watcher.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["type"], attributeOldValue: true });
    if (active && root !== document) for (const child of root.children) joinWithin(child);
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
    for (const [proto, before] of own.sheets) Object.defineProperty(proto, "adoptedStyleSheets", { ...before, get() { return sheetsOf(this); }, set(all) { setSheets(this, all); } });
    Element.prototype.attachShadow = function (...given) {
      const root = own.attachShadow.apply(this, given);
      join(root);
      return root;
    };
    style();
    join(document);
    if (document.documentElement) joinWithin(document.documentElement);
    everyFrame();
    // The page that opened this window looks after it: when it writes this one anew, nothing here runs on.
    try { opener[Symbol.for(key)].lookAfter(window); } catch {}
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
  const unseen = /[\\u00ad\\u200b-\\u200d\\u2060\\ufeff]+|\\s*\\n\\s*/g;
  /** The same text without what nobody sees in it, and where each place of it was. */
  function tightly(whole) {
    const cuts = [];
    let gone = 0;
    const text = whole.replace(unseen, (cut, at) => { gone += cut.length; cuts.push([at + cut.length - gone, gone]); return ""; });
    const back = (at) => {
      let low = 0, high = cuts.length;
      while (low < high) { const mid = (low + high) >> 1; if (cuts[mid][0] <= at) low = mid + 1; else high = mid; }
      return at + (low ? cuts[low - 1][1] : 0);
    };
    return { text, back };
  }
  /** Where a value stands in a text, also with a soft hyphen or a line break inside it. */
  function standsIn(whole, tight, value) {
    const places = [];
    for (let at = whole.indexOf(value); at !== -1; at = whole.indexOf(value, at + value.length)) places.push([at, at + value.length]);
    const bare = value.replace(unseen, "");
    if (bare.length >= 6) for (let at = tight.text.indexOf(bare); at !== -1; at = tight.text.indexOf(bare, at + bare.length)) {
      const from = tight.back(at), to = tight.back(at + bare.length - 1) + 1;
      if (!places.some((each) => each[0] <= from && each[1] >= to)) places.push([from, to]);
    }
    return places;
  }
  /** Where the values stand: for each text node, the parts of it to hide. */
  function placesIn(root) {
    const found = new Map();
    const wanted = used();
    if (wanted.length === 0) return found;
    const { nodes, whole } = textsOf(root);
    const tight = tightly(whole);
    for (const { value, name } of wanted) {
      for (const [at, end] of standsIn(whole, tight, value)) {
        say({ matched: name });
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
  const around = new Set();
  function cover() {
    highlight.clear();
    around.clear();
    for (const root of roots) for (const [node, parts] of placesIn(root)) {
      if (node.parentElement) around.add(node.parentElement);
      for (const [from, to] of parts) {
        const range = new Range();
        range.setStart(node, from);
        range.setEnd(node, to);
        highlight.add(range);
      }
    }
    if (CSS.highlights.get("proof-masked") !== highlight) CSS.highlights.set("proof-masked", highlight);
  }

  const readOf = (el) => {
    if (el.localName === "img") return el.naturalWidth === 0 ? el.alt : "";
    if (el.localName === "iframe") return el.srcdoc;
    // A list that stands open shows every option.
    if (el.localName === "select") return [...(el.size > 1 || el.multiple ? el.options : el.selectedOptions)].map((each) => each.textContent).join("\\n");
    return el.value || el.placeholder || "";
  };
  /** A frame that runs no script can't cover anything itself, so what its HTML holds is covered from here. */
  const holdsMasked = (el) => {
    if (el.localName !== "iframe" || !el.srcdoc || !el.hasAttribute("sandbox") || el.sandbox.contains("allow-scripts") || selectors.length === 0) return undefined;
    const inside = new DOMParser().parseFromString(el.srcdoc, "text/html");
    return selectors.find(({ selector }) => inside.querySelector(selector));
  };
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
  const partly = (el) => /^(input|textarea)$/.test(el.localName) && el.value.length > 2 && values.some((each) => !each.typed && each.value.startsWith(el.value));
  const hidesField = (el) => partly(el) || el.type !== "password" && (secretFields.has(el) || Boolean(holds(readOf(el))) || (el.localName === "input" && values.some((each) => each.typed && each.value === el.value)));
  /** A code typed one letter to a box. */
  function cellsOf(root) {
    const cells = [...root.querySelectorAll("input[maxlength='1']")];
    const whole = cells.map((el) => el.value || " ").join("");
    return new Set(used().flatMap(({ value, name }) => {
      const at = whole.indexOf(value);
      if (at === -1) return [];
      say({ matched: name });
      return cells.slice(at, at + value.length);
    }));
  }
  /** Elements that draw one of their own attributes, as a tooltip often does. */
  function tipsOf(root) {
    const wanted = used();
    if (wanted.length === 0) return [];
    const found = [];
    const all = root.querySelectorAll("*");
    for (const el of all) for (const attribute of el.attributes) {
      const held = attribute.value.length > 3 && wanted.find(({ value }) => attribute.value.includes(value));
      if (!held) continue;
      for (const part of ["::before", "::after"]) if (getComputedStyle(el, part).content.includes(held.value.replace(/["\\\\]/g, "\\\\$&"))) found.push([el, part, held.name]);
    }
    return found;
  }
  let fieldRules = "";
  let tips = [];
  function coverFields() {
    let rules = "";
    for (const root of roots) {
     const cells = cellsOf(root);
     for (const el of root.querySelectorAll("input, textarea, select, img[alt], iframe[srcdoc]")) {
      const framed = holdsMasked(el);
      if (!hidesField(el) && !cells.has(el) && !framed) continue;
      const held = holds(readOf(el)) || framed;
      if (held) say({ matched: held.name });
      const path = pathOf(el);
      if (path) rules += rulesFor(path);
      // The page's own transition would fade the letters out. Dots come at once, and a field keeps its size.
      if (path && /^(input|textarea)$/.test(el.localName)) rules += path + " { -webkit-text-security: disc !important }\\n";
     }
    }
    for (const el of around) {
      const path = el.isConnected && pathOf(el);
      if (path) rules += aroundText(path, el instanceof SVGElement);
    }
    for (const [path, part] of tips) rules += path + part + " { opacity: 0 !important }\\n";
    if (rules !== fieldRules) { fieldRules = rules; fieldSheet.replaceSync(rules); }
  }

  /** By its text, what a masked element said. */
  const shownByMasked = new Map();
  /** What the masked elements say, so it can be kept out of the texts too. */
  function read() {
    for (const { selector, name } of selectors) for (const root of roots) for (const el of root.querySelectorAll(selector)) {
      say({ matched: name });
      const inside = [el, ...el.querySelectorAll("input, textarea")].flatMap((each) => /^(input|textarea)$/.test(each.localName) && !/^(checkbox|radio|hidden)$/.test(each.type) ? [each.value] : []);
      const texts = textsOf(el.shadowRoot || el).nodes.map(({ node }) => node.data.trim());
      const drawnBy = ["::before", "::after"].flatMap((part) => (/^"(.*)"$/.exec(getComputedStyle(el, part).content) || []).slice(1));
      const one = new Set(texts.filter(Boolean)).size < 2;
      for (const value of [el.textContent.trim(), ...texts, ...inside, ...drawnBy]) {
        if (!value || value.length > 2000) continue;
        // A masked card has headings and buttons in it too, whose words stand all over the page.
        const telling = one || inside.includes(value) || /[\\p{N}@]/u.test(value);
        if (telling && hideable(value) && !values.some((each) => !each.typed && each.value === value)) { shownByMasked.delete(value); shownByMasked.set(value, { value, name, typed: true }); }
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
    say({ typed: el.value, name, field: location.href + " " + ids.get(el), isPassword: el.type === "password" || /password/.test(el.autocomplete || "") });
    const own = values.find((each) => each.field === el);
    const typed = true;
    if (own && el.value.startsWith(own.value)) own.value = el.value;
    else if (!values.some((each) => each.value === el.value)) values.push({ value: el.value, name, field: el, typed });
    activate();
  }
  /** A password that is a common word would cover that word all over the page. One you name is covered as it is. */
  function used() { return [...values.filter((each) => !each.typed || hideable(each.value)), ...shownByMasked.values()]; }

  function look() {
    if (!active || gone()) return;
    letGo();
    for (const root of roots) dress(root);
    read();
    if (shownByMasked.size > 200) for (const each of [...shownByMasked.keys()].slice(0, shownByMasked.size - 200)) shownByMasked.delete(each);
    cover();
    tips = [...roots].flatMap((root) => tipsOf(root).flatMap(([el, part, name]) => { say({ matched: name }); const path = pathOf(el); return path ? [[path, part]] : []; }));
    coverFields();
  }
  /** A field can be filled by a script without a word, so fields are looked at before every frame. */
  function everyFrame() {
    if (gone()) return;
    beats += 1;
    for (const el of secretFields) if (el.isConnected && el.type === "password") password(el);
    // A page that writes itself anew goes on in the same document, without what watched it.
    if (document.documentElement !== top) begin();
    dress(document);
    if (CSS.highlights.get("proof-masked") !== highlight) CSS.highlights.set("proof-masked", highlight);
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
  const opened = new Set();
  let last;
  let beats = 0;
  let beaten = -1;
  // A page behind another draws no frames, but its timers run.
  const every = window.setInterval.bind(window);
  const lookAfter = () => {
    for (const one of opened) try {
      if (one.closed) opened.delete(one);
      else one[Symbol.for(key)].anew();
    } catch { opened.delete(one); }
  };
  let top = document.documentElement;
  const begin = () => {
    if (gone()) return;
    top = document.documentElement;
    if (active) roots.delete(document);
    watcher.observe(document, { childList: true, attributes: true, attributeFilter: ["type"], attributeOldValue: true, subtree: true });
    listen();
    if (!active) return;
    join(document);
    if (top) joinWithin(top);
    look();
  };
  watcher.observe(document, { childList: true, attributes: true, attributeFilter: ["type"], attributeOldValue: true, subtree: true });
  const typed = (event) => {
    if (gone()) return;
    const el = event.composedPath()[0];
    // A text field can be drawn as dots too.
    if (el && el.localName === "input" && (el.type === "password" || secretFields.has(el) || !/^(none)?$/.test(getComputedStyle(el).webkitTextSecurity || ""))) password(el);
    if (active) look();
  };
  /** A page written anew (\`document.open\`) loses its listeners, so they are put on again. */
  function listen() {
    for (const type of ["input", "change"]) window.addEventListener(type, typed, { capture: true, passive: true });
  }
  listen();

  function more(next) {
    if (gone()) return;
    let fresh = false;
    for (const each of next.selectors) if (!selectors.some((one) => one.selector === each.selector)) { selectors.push(each); fresh = true; }
    for (const each of next.values) if (!values.some((one) => one.value === each.value)) { values.push(each); fresh = true; }
    if (document.documentElement !== top) begin();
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
      lookAfter(one) { if (opened.size === 0) every(lookAfter, 25); opened.add(one); },
      /** Called by the page that opened this window: when it writes this one, what watched it here is gone. */
      anew() {
        const now = document.getElementsByTagName("*").length + " " + (document.documentElement ? document.documentElement.textContent.length : 0);
        if (now === last && top === document.documentElement) return;
        last = now;
        begin();
        if (active && beats === beaten) everyFrame();
        beaten = beats;
      },
      join(root) { if (active) { join(root); look(); } },
      look,
      /** For the capture: whether an element is hidden, which parts of a text are, and which sheets aren't the page's. */
      hides(el) {
        if (/^(input|textarea|select|img|iframe)$/.test(el.localName) && (hidesField(el) || holdsMasked(el) || cellsOf(el.getRootNode()).has(el))) return true;
        return selectors.some(({ selector }) => el.matches(selector));
      },
      places: placesIn,
      values: () => used().map((each) => each.value),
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
  /** It is a field for passwords. */
  isPassword?: boolean;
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
  private readonly contexts = new Set<BrowserContext>();
  private readonly telling = new Map<BrowserContext, Promise<{ dispose(): Promise<void> } | undefined>>();
  /** The contexts someone typed a password in, with the last text of each field. */
  private readonly typedBy = new Map<BrowserContext, Map<string, string>>();

  constructor(masks: Mask[] = []) {
    // Playwright takes a list whose second entry is an object for a value and its options, and hands on the first.
    if (!Array.isArray(masks)) throw new Error('mask takes a list, such as mask: [".recovery-code"]. If you gave one, Playwright read it as something else: import test from proof-recipe, or write the list inside another one, mask: [[…]].');
    this.rules = (masks as unknown[]).flat().map(ruleOf);
  }

  /** The contexts someone typed a password in. */
  get typedIn(): BrowserContext[] {
    return [...this.typedBy.keys()];
  }

  /** What was typed into the password fields of a context. */
  passwordsIn(context: BrowserContext): string[] {
    return [...(this.typedBy.get(context)?.values() ?? [])];
  }

  /** What the pages told so far, for the next one to hide from its first frame. */
  private get knownNow(): (Secret & { typed: true })[] {
    return [...this.typed.values(), ...[...this.found.values()].slice(-200)].map((each) => ({ ...each, typed: true }));
  }

  /** A page that opens later gets them before it is drawn, not after it has asked. */
  private tellNext(): void {
    for (const context of this.contexts) {
      const before = this.telling.get(context);
      const script = `(({ values, key }) => { const known = window[Symbol.for(key)]; if (known && known.on === document) known.more({ selectors: [], values }); })(${JSON.stringify({ values: this.knownNow, key: masksOnPage })})`;
      this.telling.set(context, context.addInitScript({ content: script }).catch(() => undefined));
      void before?.then((one) => one?.dispose()).catch(() => undefined);
    }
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
      if (told.ask) return this.knownNow;
      // A field someone masked is as hidden as one for a password, but typing in it signs nobody in.
      const known: Map<string, string> | undefined = this.typedBy.get(from);
      if (told.typed !== undefined && told.field !== undefined && (told.isPassword || known?.has(told.field))) this.typedBy.set(from, (known ?? new Map<string, string>()).set(told.field, told.typed));
      this.heard(told);
      if (told.typed !== undefined || told.value !== undefined) this.tellNext();
      return undefined;
    });
    await context.addInitScript({ content: this.script });
    this.contexts.add(context);
    context.on("close", () => this.contexts.delete(context));
    if (this.knownNow.length > 0) this.tellNext();
    for (const page of context.pages()) await this.now(page);
    // Some documents never run that script: a frame that may run none, a window another page writes.
    const follow = (page: Page): void => {
      void this.now(page);
      page.on("framenavigated", (frame) => void this.inside(frame));
    };
    for (const page of context.pages()) follow(page);
    context.on("page", follow);
  }

  private async inside(frame: Frame): Promise<void> {
    await unheard(() => frame.evaluate(this.script)).catch(() => undefined);
  }

  /** On a page that was open before the masks were known. */
  async now(page: Page): Promise<void> {
    await Promise.all(page.frames().map((frame) => this.inside(frame)));
  }
}
