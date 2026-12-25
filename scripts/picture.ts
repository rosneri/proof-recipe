import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

/** docs/player.png, the picture in the README: the example player, on the check that a wrong password is refused. */
export async function takePicture(): Promise<void> {
  const browser = await chromium.launch(process.env.PROOF_CHROMIUM ? { executablePath: process.env.PROOF_CHROMIUM } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 840 }, deviceScaleFactor: 2 });
    await page.goto(new URL("../examples/selftest/index.html", import.meta.url).href);
    await page.locator("section.proof:visible, article:visible").first().waitFor();
    for (let check = 0; check < 2; check += 1) {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(700);
    }
    await page.screenshot({ path: fileURLToPath(new URL("../docs/player.png", import.meta.url)), animations: "disabled" });
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await takePicture();
