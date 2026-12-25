import type { Browser } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The pictures of a run, small enough to go inside the player and stored once each. */

export interface InlinedPicture {
  file: string;
  /** A data: address. */
  data: string;
}

/** As wide as the player ever shows one. */
const widest = 1000;

/** How a data: address of this file begins. */
export function dataOf(file: string): string {
  return `data:image/${file.endsWith(".jpg") ? "jpeg" : "png"};base64,`;
}

/** Runs in an empty page of its own. */
async function smaller(browser: Browser, pngs: string[]): Promise<string[]> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ([all, most]) => {
        const out: string[] = [];
        for (const each of all) {
          const picture = await createImageBitmap(await (await fetch(each)).blob());
          const scale: number = Math.min(1, most / picture.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(picture.width * scale);
          canvas.height = Math.round(picture.height * scale);
          const context = canvas.getContext("2d")!;
          context.imageSmoothingQuality = "high";
          context.drawImage(picture, 0, 0, canvas.width, canvas.height);
          const webp: string = canvas.toDataURL("image/webp", 0.8);
          out.push(webp.length < each.length ? webp : each);
        }
        return out;
      },
      [pngs, widest] as const,
    );
  } finally {
    await page.close();
  }
}

/** Reads the pictures into the player's own form. Without a browser they go in as they are. */
export async function inlinedPictures(folder: string, files: string[], browser: Browser | undefined): Promise<InlinedPicture[]> {
  const byContent = new Map<string, { data: string; files: string[] }>();
  for (const file of new Set(files)) {
    try {
      const png: Buffer = readFileSync(join(folder, file));
      const key: string = createHash("sha1").update(png).digest("hex");
      const known = byContent.get(key);
      if (known) known.files.push(file);
      else byContent.set(key, { data: `${dataOf(file)}${png.toString("base64")}`, files: [file] });
    } catch {
      continue;
    }
  }
  const all = [...byContent.values()];
  if (browser) {
    const parts: (typeof all)[] = [];
    for (let at = 0; at < all.length; at += 20) parts.push(all.slice(at, at + 20));
    await Promise.all(
      [0, 1, 2].map(async (first) => {
        for (let at = first; at < parts.length; at += 3) {
          const part = parts[at]!;
          const small: string[] = await smaller(browser, part.map((each) => each.data)).catch(() => []);
          small.forEach((data, index) => (part[index]!.data = data));
        }
      }),
    );
  }
  return all.flatMap(({ data, files: same }) => same.map((file) => ({ file, data })));
}
