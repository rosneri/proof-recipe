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
  /** False for an event a script made: the tool's caller knows if Playwright did. */
  real: boolean;
  kind: Touch["kind"];
  ms: number;
  box: [number, number, number, number];
  window?: [number, number];
}

const world = "proof-recipe";
const teller = "proofTouched";

/** Runs in every document. Kept as a string so it needs no bundling. */
const inEveryPage = `(() => {
  if (window.proofHears) return;
  window.proofHears = true;
  /** From this frame's pixels to the ones of the whole window. */
  function placed(x, y, event) {
    for (let at = window; at !== top; at = at.parent) {
      let frame;
      try { frame = at.frameElement; } catch {}
      // A frame of another site can't see its own place, but a click says where on the screen it was.
      if (!frame) return event.screenX === undefined ? undefined : [x + event.screenX - event.clientX - window.screenX, y + event.screenY - event.clientY - window.screenY];
      const box = frame.getBoundingClientRect();
      const style = frame.ownerDocument.defaultView.getComputedStyle(frame);
      x += box.x + frame.clientLeft + parseFloat(style.paddingLeft);
      y += box.y + frame.clientTop + parseFloat(style.paddingTop);
    }
    const view = top.visualViewport;
    return [(x - view.offsetLeft) * view.scale, (y - view.offsetTop) * view.scale, view.scale];
  }
  function tell(kind, event, box) {
    const at = placed(box.x, box.y, event);
    if (!at) return;
    const scale = at[2] || 1;
    let size;
    try { size = [Math.round(top.visualViewport.width * scale), Math.round(top.visualViewport.height * scale)]; } catch {}
    window.${teller}(JSON.stringify({ real: event.isTrusted, kind, ms: performance.timeOrigin + performance.now(), box: [at[0], at[1], box.width * scale, box.height * scale], window: size }));
  }
  const options = { capture: true, passive: true };
  let last;
  window.addEventListener("pointerdown", (event) => { if (event.isTrusted) { last = undefined; tell("click", event, { x: event.clientX, y: event.clientY, width: 0, height: 0 }); } }, options);
  const typed = (event) => {
    const field = event.composedPath()[0];
    // A box is ticked and a button pressed with a click, which was heard already.
    if (!(field instanceof Element) || field === last || /^(checkbox|radio|button|submit)$/.test(field.type)) return;
    if (event.isTrusted) last = field;
    tell("type", event, field.getBoundingClientRect());
  };
  window.addEventListener("input", typed, options);
  window.addEventListener("change", (event) => { if (!event.isTrusted) typed(event); }, options);
})()`;

/** Tells `touched` of everything done on this page from now on. Chromium only: elsewhere it hears nothing. */
export async function hearTouches(page: Page, touched: (touch: Touch) => void, lastCall: () => string | undefined): Promise<void> {
  let answered: string | undefined;
  const heard = ({ name, payload }: { name: string; payload: string }): void => {
    if (name !== teller) return;
    const { real, kind, ms, box, window } = JSON.parse(payload) as Told;
    // Playwright picks an option, and sets a date, by script. So may the app, but not in answer to nothing.
    if (!real) {
      const call: string | undefined = lastCall();
      if (!call || call === answered) return;
      answered = call;
    }
    const size = page.viewportSize() ?? (window && { width: window[0], height: window[1] });
    if (!size) return;
    const [x, y, width, height] = box;
    touched({ ms, page, kind, x, y, width, height, window: size });
  };
  const hear = async (session: CDPSession): Promise<void> => {
    session.on("Runtime.bindingCalled", heard);
    await session.send("Runtime.enable");
    await session.send("Runtime.addBinding", { name: teller, executionContextName: world });
    await session.send("Page.addScriptToEvaluateOnNewDocument", { source: inEveryPage, worldName: world, runImmediately: true });
    await session.send("Page.enable");
  };
  const within = (work: () => Promise<void>): Promise<void> => unheard(work).catch(() => undefined);
  await within(async () => hear(await page.context().newCDPSession(page)));
  // A frame of another site runs by itself, and has to be asked by itself. For any other this fails.
  const apart = (frame: Frame): void => void within(async () => hear(await page.context().newCDPSession(frame)));
  page.on("framenavigated", (frame) => { if (frame !== page.mainFrame()) apart(frame); });
}
