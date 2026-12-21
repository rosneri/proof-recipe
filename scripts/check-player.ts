import { chromium, type Locator, type Page } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Opens the player the selftest just wrote and checks what a viewer sees: the page as HTML shows
 * only while stopped on its mark, never while the video plays or after stepping away from it.
 */
const out: string = fileURLToPath(new URL("../out/", import.meta.url));
const run: string | undefined = readdirSync(out).sort().at(-1);
if (!run || !existsSync(`${out}${run}/index.html`)) throw new Error("No player in out/: run the selftest first.");

const chromiumPath: string | undefined = process.env.PROOF_CHROMIUM;
const browser = await chromium.launch(chromiumPath ? { executablePath: chromiumPath } : {});
const failures: string[] = [];

function expectThat(ok: boolean, what: string): void {
  process.stdout.write(`${ok ? "ok  " : "FAIL"} ${what}\n`);
  if (!ok) failures.push(what);
}

async function shown(page: Page, section: Locator): Promise<boolean> {
  return section.locator("iframe.page").evaluate((frame) => !(frame as HTMLIFrameElement).hidden);
}

try {
  const page: Page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  await page.goto(`file://${out}${run}/index.html`);
  await page.locator("#exitfocus").click().catch(() => undefined);
  const section: Locator = page.locator("section", { hasText: "the profile page is kept as HTML" }).first();
  await section.scrollIntoViewIfNeeded();

  await section.getByRole("button", { name: "Mark ▸" }).click();
  expectThat(await shown(page, section), "stopped on a mark with a capture: the page shows");

  await section.getByRole("button", { name: "Frame ▸" }).click();
  await section.getByRole("button", { name: "Frame ▸" }).click();
  await section.getByRole("button", { name: "Frame ▸" }).click();
  expectThat(!(await shown(page, section)), "stopped three frames after the mark: the video shows");

  await section.getByRole("button", { name: "◂ Mark" }).click();
  expectThat(await shown(page, section), "back on the mark: the page shows again");

  await section.locator("video").evaluate((video) => (video as HTMLVideoElement).play());
  await page.waitForTimeout(300);
  expectThat(!(await shown(page, section)), "while the video plays: the video shows");

  const group: Locator = page.locator("section.group", { hasText: "a member changes their display name" }).first();
  await group.scrollIntoViewIfNeeded();
  expectThat(await group.getByRole("tab", { name: "A short name is saved as typed" }).isVisible(), "variation tab shows its description, not only the slug");
  expectThat(await group.getByRole("tab", { name: "Spaces around a name are trimmed" }).isVisible(), "each variation tab has its own description");
  await group.getByRole("tab", { name: "Compare all" }).click();
  expectThat(await group.locator(".col h4", { hasText: "A name over 24 characters is refused" }).isVisible(), "compare view names the variation by its description");
  expectThat(await group.locator(".col .params", { hasText: "too-long" }).first().isVisible(), "compare view still shows the slug beside the description");

  await group.getByRole("tab", { name: "Spaces around a name are trimmed" }).click();
  const twice: Locator = group.locator("section.variation").filter({ has: page.getByRole("heading", { name: "Spaces around a name are trimmed" }) }).first();
  await twice.locator("video").evaluate((video) => {
    const clip = video as HTMLVideoElement;
    clip.pause();
    clip.currentTime = 0;
    clip.dispatchEvent(new Event("seeked"));
  });
  const lead: Locator = twice.locator(".lead");
  expectThat(await lead.isVisible(), "first frame of a variation: the explanation card shows, not the video");
  expectThat((await lead.innerText()).includes("Spaces around a name are trimmed"), "the card names the variation");
  expectThat((await lead.innerText()).includes("The header shows Ada Lovelace"), "the card lists the check about to play");
  await twice.locator("video").evaluate((video) => (video as HTMLVideoElement).play());
  await page.waitForTimeout(300);
  expectThat(!(await lead.isVisible()), "once the video plays: the explanation card hides");
} finally {
  await browser.close();
}

if (failures.length > 0) {
  process.stderr.write(`${failures.length} player check(s) failed.\n`);
  process.exitCode = 1;
}
