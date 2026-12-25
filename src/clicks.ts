import type { Page } from "@playwright/test";
import { createRequire } from "node:module";

/** Shows on the page itself, and so in its recording, where each click lands and which field is typed in. */

const { version } = createRequire(import.meta.url)("@playwright/test/package.json") as { version: string };

/** Playwright can leave out its own label, which repeats typed text, from 1.64 on. */
function showsWithoutWords(of: string): boolean {
  const [major = 0, minor = 0] = of.split(".").map((each) => Number.parseInt(each, 10));
  return major > 1 || (major === 1 && minor >= 64);
}

export const canShowClicks: boolean = showsWithoutWords(version);

export const clicksNote = `Clicks are not marked in the recordings: that needs Playwright 1.64 or newer, and this is ${version}.`;

/** What Playwright draws over the page. */
export const overlay = "x-pw-glass";

/** For a picture used as evidence, which shows the page without the marks. */
export const unmarked: { style?: string } = canShowClicks ? { style: `${overlay}{display:none!important}` } : {};

/** Long enough to see. The click itself comes after it. */
const shownFor = 400;

const violet = "#7c3aed";
const look = {
  // It says what is typed, and what the element is called.
  title: "display:none",
  point: `width:34px;height:34px;box-sizing:border-box;border:3px solid ${violet};border-radius:50%;background:rgba(124,58,237,.22);box-shadow:0 0 0 2px #fff`,
  highlight: `box-sizing:border-box;outline:3px solid ${violet};outline-offset:2px;border-radius:4px;box-shadow:0 0 0 7px rgba(255,255,255,.75)`,
};

export async function showClicks(page: Page): Promise<void> {
  if (!canShowClicks) return;
  const { screencast } = page as unknown as { screencast: { showActions(options: object): Promise<unknown> } };
  await screencast.showActions({ duration: shownFor, cursor: "pointer", style: look });
}
