import type { CDPSession, Frame, Page } from "@playwright/test";
import { unheard } from "./looks.js";

/**
 * Hears where each click lands and which field is typed in, so the player can point at it. It only
 * listens, from a world of its own in the browser: nothing is drawn on the page, nothing waits, and
 * the app can't tell. What is typed is not read.
 */

/** Where someone acted on a page, in its window's pixels: a click at a point, or a field typed in. */
export interface Touch {
  ms: number;
  /** When what was touched last came to its place, by a scroll or a change of the page: just now, or never seen there yet. */
  since?: number | "unseen";
  /** When the page was first drawn after it, if what was touched stood there still. */
  stayed?: number;
  page: Page;
  kind: "click" | "type";
  x: number;
  y: number;
  width: number;
  height: number;
  /** How large the window was. */
  window: { width: number; height: number };
}

interface Told {
  /** Alone with `id`: what was pressed stood there still when the page was drawn next. */
  stayed?: number;
  id: number;
  /** False for an event a script made: the tool's caller knows if Playwright did. */
  real: boolean;
  kind: Touch["kind"];
  ms: number;
  box: [number, number, number, number];
  window?: [number, number];
  since?: number | "unseen";
  /** The box is in the pixels of a frame of another site, which can't see where it stands itself: this many frames out. */
  apart?: number;
}

interface Call {
  name: string;
  payload: string;
  executionContextId: number;
}

interface Place {
  x: number;
  y: number;
  scale: number;
}

/** From the pixels inside a frame to the ones of the page it stands on. It may be drawn smaller than it is. Run in the page. */
function outOf(frame: HTMLElement, { x, y, scale }: Place): Place {
  const box = frame.getBoundingClientRect();
  const style = getComputedStyle(frame);
  const drawn: number = frame.offsetWidth > 0 ? box.width / frame.offsetWidth : 1;
  return { x: box.x + (frame.clientLeft + parseFloat(style.paddingLeft) + x) * drawn, y: box.y + (frame.clientTop + parseFloat(style.paddingTop) + y) * drawn, scale: scale * drawn };
}

/** From the pixels of a page to the ones of its window, which can be zoomed in on. Run in the page. */
function onScreen({ x, y, scale }: Place): Place {
  const view = window.visualViewport!;
  return { x: (x - view.offsetLeft) * view.scale, y: (y - view.offsetTop) * view.scale, scale: scale * view.scale };
}

type Since = Touch["since"];

/** What came to its place inside something that came to its own. */
const later = (one: Since, other: Since): Since => (one === "unseen" || other === "unseen" ? "unseen" : one === undefined || other === undefined ? one ?? other : Math.max(one, other));

/** The frames that one process of the browser draws, as far as it says. A frame of another site can be among them, or have a process of its own. */
class Drawn {
  /** The frame each world of ours is in, by the world's number. */
  readonly worlds = new Map<number, string>();
  private readonly parents = new Map<string, string>();
  root: string | undefined;

  constructor(
    readonly session: CDPSession,
    /** The one that all the others are in. */
    readonly outermost: Frame,
  ) {
    session.on("Runtime.executionContextCreated", ({ context }) => {
      const { frameId } = (context.auxData ?? {}) as { frameId?: string };
      if (context.name === world && frameId) this.worlds.set(context.id, frameId);
    });
    session.on("Runtime.executionContextDestroyed", ({ executionContextId }) => this.worlds.delete(executionContextId));
    session.on("Page.frameAttached", ({ frameId, parentFrameId }) => this.parents.set(frameId, parentFrameId));
  }

  async learn(): Promise<void> {
    type Tree = { frame: { id: string }; childFrames?: Tree[] };
    const note = ({ frame, childFrames = [] }: Tree): void => childFrames.forEach((each) => {
      this.parents.set(each.frame.id, frame.id);
      note(each);
    });
    const { frameTree } = await this.session.send("Page.getFrameTree");
    this.root = frameTree.frame.id;
    note(frameTree);
  }

  parentOf(frame: string): string | undefined {
    return this.parents.get(frame);
  }

  /** The element of a frame, in the frame it stands in. One with a process of its own may have left before it was heard of here, so each is tried. */
  async elementOf(frame: string): Promise<{ element: string; around: string }> {
    const { backendNodeId } = await this.session.send("DOM.getFrameOwner", { frameId: frame });
    const parent: string | undefined = this.parentOf(frame);
    for (const [executionContextId, around] of [...this.worlds].reverse()) {
      if (parent !== undefined && around !== parent) continue;
      const element: string | undefined = await this.session.send("DOM.resolveNode", { backendNodeId, executionContextId }).then(({ object }) => object.objectId, () => undefined);
      if (element !== undefined && (await this.ask<boolean>(element, "return this.ownerDocument === document;").catch(() => false))) return { element, around };
    }
    throw new Error("The page around the frame is gone.");
  }

  async ask<T>(element: string, question: string, ...args: unknown[]): Promise<T> {
    const { result, exceptionDetails } = await this.session.send("Runtime.callFunctionOn", {
      objectId: element,
      functionDeclaration: `function (...all) { ${question} }`,
      arguments: args.map((value) => ({ value })),
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value as T;
  }
}

/** Where something in a frame of another site stands in the window, and since when the frames around it stand where they do. */
async function fromApart(all: Drawn[], within: Drawn, frame: string, ms: number, place: Place): Promise<{ at: Place; since: Since }> {
  let at: Place = place;
  let drawn: Drawn = within;
  let one: string = frame;
  const since: Promise<Since>[] = [];
  for (;;) {
    if (one === drawn.root) {
      // The outermost of its process: the page around it is drawn by another.
      let next: Drawn | undefined;
      for (let around = drawn.outermost.parentFrame(); around && !next; around = around.parentFrame()) next = all.find((each) => each.outermost === around);
      if (!next) break;
      drawn = next;
    }
    const { element, around } = await drawn.elementOf(one);
    at = await drawn.ask<Place>(element, "return window.proofPlaced(this, ...all);", at);
    since.push(drawn.ask<Since | null>(element, "return window.proofStood(this, ...all);", ms).then((each) => each ?? undefined, () => undefined));
    one = around;
  }
  return { at, since: (await Promise.all(since)).reduce(later, undefined) };
}

const world = "proof-recipe";
const teller = "proofTouched";

/** Runs in every document. Kept as a string so it needs no bundling. */
const inEveryPage = `(() => {
  if (window.proofHears) return;
  window.proofHears = true;
  const later = (one, other) => (one === "unseen" || other === "unseen" ? "unseen" : one === undefined ? other : other === undefined ? one : Math.max(one, other));
  const outOf = ${outOf.toString()};
  const onScreen = ${onScreen.toString()};
  /** From this frame's pixels to the ones of the whole window, and since when the frames around it stand where they do. */
  function placed(x, y) {
    let place = { x, y, scale: 1 }, since, out = 0;
    for (let at = window; at !== top; at = at.parent, out += 1) {
      let frame;
      try { frame = at.frameElement; } catch {}
      if (!frame) return { ...place, since, apart: out };
      place = outOf(frame, place);
      try { since = later(since, at.parent.proofCame(frame)); } catch {}
    }
    return { ...onScreen(place), since };
  }
  // The same, one frame at a time, for a frame of another site.
  window.proofPlaced = (frame, place) => (window === top ? onScreen(outOf(frame, place)) : outOf(frame, place));
  window.proofCame = (el) => cameWhen(around(el), Infinity);
  // This is asked after the press. A scroll that is told right after it was made before it.
  window.proofStood = async (frame, ms) => {
    const path = around(frame);
    await Promise.race([new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))), new Promise((done) => setTimeout(done, 100))]);
    if (scrolls.some(({ at, el }) => path.has(el) && at > ms && at < ms + 50)) return "unseen";
    return timesOf(path, ms).at(-1);
  };
  function around(el) {
    const path = new Set();
    for (let at = el; at; at = at.assignedSlot || at.parentNode || at.host) path.add(at);
    return path;
  }
  const now = () => performance.timeOrigin + performance.now();
  // What was pressed may have come to its place a moment ago, by a scroll or a change of the page. A recording
  // has not always seen it there, so it is told since when it stands where it does.
  const options = { capture: true, passive: true };
  const scrolls = [];
  const changes = [];
  const places = new WeakMap();
  const placeOf = (el) => (el.nodeType === 9 ? el.scrollingElement || el.documentElement : el);
  window.addEventListener("scroll", (event) => {
    const el = placeOf(event.target);
    places.set(el, [el.scrollLeft, el.scrollTop]);
    scrolls.push({ at: now(), el });
    if (scrolls.length > 40) scrolls.shift();
  }, options);
  const noted = (records, at) => {
    changes.push({ at, records: records.slice(0, 200) });
    while (changes.length > 1 && at - changes[0].at > 500 || changes.length > 60) changes.shift();
  };
  const watcher = new MutationObserver((records) => noted(records, now()));
  watcher.observe(document, { subtree: true, childList: true, attributes: true });
  // Where the mouse is over something before it presses, that stood there already: what changes on it then is a hover.
  let over;
  window.addEventListener("pointermove", (event) => {
    if (!event.isTrusted) return;
    const el = event.composedPath()[0];
    const box = el.getBoundingClientRect ? el.getBoundingClientRect() : { x: 0, y: 0 };
    if (!over || over.el !== el || Math.abs(over.x - box.x) > 1 || Math.abs(over.y - box.y) > 1) over = { el, x: box.x, y: box.y, at: now() };
  }, options);
  function hovered(event) {
    const el = event.composedPath()[0];
    if (!over || over.el !== el || !el.getBoundingClientRect) return Infinity;
    const box = el.getBoundingClientRect();
    return Math.abs(over.x - box.x) <= 1 && Math.abs(over.y - box.y) <= 1 ? over.at : Infinity;
  }
  const brought = (path) => (each) => (each.type === "attributes" ? path.has(each.target) : [...each.addedNodes].some((node) => path.has(node)));
  /** When something on the way to it was scrolled or changed, up to a moment, the last one last. */
  function timesOf(path, scrolled, changed = scrolled) {
    return [...scrolls.filter(({ at, el }) => at <= scrolled && path.has(el)), ...changes.filter(({ at, records }) => at < changed && records.some(brought(path)))].map(({ at }) => at).sort((a, b) => a - b);
  }
  function cameWhen(path, until) {
    // A scroll is told when it is drawn. One that has not been told yet has not been drawn.
    for (const el of path) if (el.nodeType === 1 && (el.scrollTop || el.scrollLeft || places.has(el))) {
      const [left, top] = places.get(el) || [0, 0];
      if (Math.abs(el.scrollTop - top) > 1 || Math.abs(el.scrollLeft - left) > 1) return "unseen";
    }
    if (until === Infinity) {
      const records = watcher.takeRecords();
      if (records.length) noted(records, now());
      if (records.some(brought(path))) return "unseen";
    }
    return timesOf(path, Infinity, until).at(-1);
  }
  function tell(kind, event, box) {
    const { x, y, scale, since, apart } = placed(box.x, box.y);
    const came = cameWhen(new Set(event.composedPath()), event.type === "pointerdown" ? hovered(event) : Infinity);
    let size;
    try { size = [Math.round(top.visualViewport.width * top.visualViewport.scale), Math.round(top.visualViewport.height * top.visualViewport.scale)]; } catch {}
    window.${teller}(JSON.stringify({ real: event.isTrusted, kind, ms: now(), box: [x, y, box.width * scale, box.height * scale], window: size, since: later(came, since), apart, id: ++told }));
    const id = told, el = event.composedPath()[0];
    if (!el.getBoundingClientRect) return;
    const was = el.getBoundingClientRect();
    requestAnimationFrame(() => {
      const is = el.getBoundingClientRect();
      const there = kind === "type" || !(el.getRootNode().elementFromPoint) || el.contains(el.getRootNode().elementFromPoint(event.clientX, event.clientY));
      if (el.isConnected && there && Math.abs(is.x - was.x) <= 1 && Math.abs(is.y - was.y) <= 1) window.${teller}(JSON.stringify({ id, stayed: now() }));
    });
  }
  let told = 0;
  let last, lastAt = 0;
  // After Enter the same field is typed in anew.
  window.addEventListener("keydown", (event) => { if (event.key === "Enter") last = undefined; }, options);
  window.addEventListener("pointerdown", (event) => { if (event.isTrusted) { last = undefined; tell("click", event, { x: event.clientX, y: event.clientY, width: 0, height: 0 }); } }, options);
  const typed = (event) => {
    const field = event.composedPath()[0];
    // A box is ticked and a button pressed with a click, which was heard already.
    if (!(field instanceof Element) || /^(checkbox|radio|button|submit)$/.test(field.type)) return;
    const again = field === last && now() - lastAt < 1000;
    if (event.isTrusted) { last = field; lastAt = now(); }
    if (again) return;
    tell("type", event, field.getBoundingClientRect());
  };
  window.addEventListener("input", typed, options);
  window.addEventListener("change", (event) => { if (!event.isTrusted) typed(event); }, options);
})()`;

/** Tells `touched` of everything done on this page from now on, some of it a moment later. Chromium only: elsewhere it hears nothing. */
export async function hearTouches(page: Page, touched: (touch: Touch | Promise<Touch | undefined>) => void, lastCall: () => string | undefined): Promise<void> {
  let answered: string | undefined;
  const all = new Map<string, Touch>();
  const drawn: Drawn[] = [];
  const heard = (within: Drawn, { name, payload, executionContextId: from }: Call): void => {
    if (name !== teller) return;
    const { real, kind, ms, box, window, since, apart, id, stayed } = JSON.parse(payload) as Told;
    const key = `${from} ${id}`;
    const one: Touch | undefined = all.get(key);
    if (stayed !== undefined) {
      if (one) one.stayed = stayed;
      return;
    }
    // Playwright picks an option, and sets a date, by script. So may the app, but not in answer to nothing.
    const call: string | undefined = lastCall();
    if (!real && (!call || call === answered)) return;
    if (!real || kind === "type") answered = call;
    const size = page.viewportSize() ?? (window && { width: window[0], height: window[1] });
    if (!size) return;
    const [x, y, width, height] = box;
    const touch: Touch = { ms, page, kind, x, y, width, height, window: size, ...(since !== undefined && { since }) };
    all.set(key, touch);
    if (apart === undefined) return touched(touch);
    let frame: string | undefined = within.worlds.get(from);
    for (let out = 0; out < apart; out += 1) frame = frame && within.parentOf(frame);
    if (!frame) return;
    const found = unheard(() => fromApart(drawn, within, frame, ms, { x, y, scale: 1 }));
    touched(found.then(({ at, since: stood }) => Object.assign(touch, { x: at.x, y: at.y, width: width * at.scale, height: height * at.scale, since: later(since, stood) }), () => undefined));
  };
  const hear = async (session: CDPSession, frame: Frame): Promise<void> => {
    const one = new Drawn(session, frame);
    // A frame that went to another site has a new process, which knows it from here on.
    const old: number = drawn.findIndex((each) => each.outermost === frame);
    drawn.splice(old === -1 ? drawn.length : old, old === -1 ? 0 : 1, one);
    session.on("Runtime.bindingCalled", (call: Call) => heard(one, call));
    await session.send("Runtime.enable");
    await session.send("Runtime.addBinding", { name: teller, executionContextName: world });
    await session.send("Page.addScriptToEvaluateOnNewDocument", { source: inEveryPage, worldName: world, runImmediately: true });
    await session.send("Page.enable");
    await one.learn();
  };
  const within = (work: () => Promise<void>): Promise<void> => unheard(work).catch(() => undefined);
  await within(async () => hear(await page.context().newCDPSession(page), page.mainFrame()));
  // A frame of another site runs by itself, and has to be asked by itself. For any other this fails.
  const apart = (frame: Frame): void => void within(async () => hear(await page.context().newCDPSession(frame), frame));
  page.on("framenavigated", (frame) => { if (frame !== page.mainFrame()) apart(frame); });
}
