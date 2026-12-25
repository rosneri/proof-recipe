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
  /** The box is in the pixels of a frame of another site, which can't see where it stands itself. */
  apart?: true;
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

/** Where something in a frame of another site stands in the window. */
async function fromApart(frame: Frame, place: Place): Promise<Place> {
  let at: Place = place;
  for (let one: Frame = frame; one.parentFrame(); one = one.parentFrame()!) {
    const element = await one.frameElement();
    at = await element.evaluate(outOf as (element: unknown, place: Place) => Place, at);
  }
  return frame.page().mainFrame().evaluate(onScreen, at);
}

const world = "proof-recipe";
const teller = "proofTouched";

/** Runs in every document. Kept as a string so it needs no bundling. */
const inEveryPage = `(() => {
  if (window.proofHears) return;
  window.proofHears = true;
  /** From this frame's pixels to the ones of the whole window. */
  function placed(x, y) {
    let scale = 1;
    for (let at = window; at !== top; at = at.parent) {
      let frame;
      try { frame = at.frameElement; } catch {}
      if (!frame) return { x, y, scale, apart: true };
      const box = (${outOf.toString()})(frame, { x, y, scale });
      ({ x, y, scale } = box);
    }
    return (${onScreen.toString()})({ x, y, scale });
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
  function sinceWhen(event) {
    const until = event.type === "pointerdown" ? hovered(event) : Infinity;
    const path = new Set(event.composedPath());
    // A scroll is told when it is drawn. One that has not been told yet has not been drawn.
    for (const el of path) if (el.nodeType === 1 && (el.scrollTop || el.scrollLeft || places.has(el))) {
      const [left, top] = places.get(el) || [0, 0];
      if (Math.abs(el.scrollTop - top) > 1 || Math.abs(el.scrollLeft - left) > 1) return "unseen";
    }
    const brought = (each) => (each.type === "attributes" ? path.has(each.target) : [...each.addedNodes].some((node) => path.has(node)));
    if (until === Infinity && watcher.takeRecords().some(brought)) return "unseen";
    const times = [...scrolls.filter(({ el }) => path.has(el)).map(({ at }) => at), ...changes.filter(({ at, records }) => at < until && records.some(brought)).map(({ at }) => at)];
    return times.length ? Math.max(...times) : undefined;
  }
  function tell(kind, event, box) {
    const { x, y, scale, apart } = placed(box.x, box.y);
    let size;
    try { size = [Math.round(top.visualViewport.width * top.visualViewport.scale), Math.round(top.visualViewport.height * top.visualViewport.scale)]; } catch {}
    window.${teller}(JSON.stringify({ real: event.isTrusted, kind, ms: now(), box: [x, y, box.width * scale, box.height * scale], window: size, since: sinceWhen(event), apart, id: ++told }));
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
  const heard = (frame: Frame, { name, payload, executionContextId: from }: Call): void => {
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
    if (!apart) return touched(touch);
    touched(unheard(() => fromApart(frame, { x, y, scale: 1 })).then((at) => Object.assign(touch, { x: at.x, y: at.y, width: width * at.scale, height: height * at.scale }), () => undefined));
  };
  const hear = async (session: CDPSession, frame: Frame): Promise<void> => {
    session.on("Runtime.bindingCalled", (call: Call) => heard(frame, call));
    await session.send("Runtime.enable");
    await session.send("Runtime.addBinding", { name: teller, executionContextName: world });
    await session.send("Page.addScriptToEvaluateOnNewDocument", { source: inEveryPage, worldName: world, runImmediately: true });
    await session.send("Page.enable");
  };
  const within = (work: () => Promise<void>): Promise<void> => unheard(work).catch(() => undefined);
  await within(async () => hear(await page.context().newCDPSession(page), page.mainFrame()));
  // A frame of another site runs by itself, and has to be asked by itself. For any other this fails.
  const apart = (frame: Frame): void => void within(async () => hear(await page.context().newCDPSession(frame), frame));
  page.on("framenavigated", (frame) => { if (frame !== page.mainFrame()) apart(frame); });
}
