import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { Mistake } from "./mistake.js";

/**
 * A theme is a CSS file that goes after the player's own styles, in the player and in its videos.
 * What it names with `url()` goes inside, so the player stays one file.
 */

const kinds: Record<string, string> = { ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

export function themeOf(path: string): string {
  if (!existsSync(path)) throw new Mistake(`There is no theme at ${path}.`);
  const css: string = readFileSync(path, "utf8").replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (whole: string, _: string, named: string) => {
    if (named.startsWith("data:") || named.startsWith("#")) return whole;
    const kind: string | undefined = kinds[extname(named).toLowerCase()];
    const file: string = resolve(dirname(path), named);
    if (kind === undefined || !existsSync(file)) throw new Mistake(`The theme ${path} names ${named}, which is not a font or a picture beside it.`);
    return `url("data:${kind};base64,${readFileSync(file).toString("base64")}")`;
  });
  if (css.includes("<")) throw new Mistake(`The theme ${path} has a "<" in it, which a page's styles can't hold.`);
  return css;
}
