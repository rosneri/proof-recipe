import type { Page } from "@playwright/test";
import { setTimeout as sleep } from "node:timers/promises";
import { unheard } from "./looks.js";

/** Tells when a page that was just opened is worth filming. */

/** The longest a page is waited on. */
const longest = 5_000;
/** With something on screen and nothing arriving for this long, it is ready. */
const quiet = 250;

interface Seen {
  drawn: boolean;
  /** Milliseconds from the page's request to its first drawing, when the browser says. */
  took?: number;
}

function look(page: Page): Promise<Seen> {
  return page.evaluate(() => {
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    const body = document.body;
    const drawn = Boolean(body && (body.innerText.trim() !== "" || body.querySelector("img,svg,canvas,video,input,button")));
    return { drawn, ...(paint && { took: paint.startTime }) };
  });
}

/**
 * Watches `page` from before its first load. `ready` waits, at most five seconds, until something
 * is on screen and no more is arriving, and gives back how long the page took to draw. It never
 * throws and never waits on the page's own clock, which a flow can stop.
 */
export function drawing(page: Page): { ready: () => Promise<number | undefined> } {
  let last: number = Date.now();
  const stir = (): void => void (last = Date.now());
  for (const event of ["request", "requestfinished", "requestfailed", "domcontentloaded", "load"] as const) page.on(event as "load", stir);

  async function ready(): Promise<number | undefined> {
    const until: number = Date.now() + longest;
    let seen: Seen | undefined;
    while (Date.now() < until && !page.isClosed()) {
      seen = await unheard(() => Promise.race([look(page).catch(() => undefined), sleep(1_000, undefined)]));
      if (seen?.drawn && Date.now() - last >= quiet) break;
      await sleep(50);
    }
    for (const event of ["request", "requestfinished", "requestfailed", "domcontentloaded", "load"] as const) page.off(event as "load", stir);
    return seen?.took;
  }
  return { ready };
}
