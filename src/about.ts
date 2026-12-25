import { Mistake } from "./mistake.js";

/** What a run is about, in the words of whoever ran it: a title, and a link to the change or the ticket. */

export interface Link {
  href: string;
  /** Short enough to read: "acme/shop#812", "linear.app/shop/issue/SHOP-12". */
  text: string;
}

/** A link that may be shown. A player can come from anyone, so only an ordinary web address is one. */
export function linkOf(link: string | undefined): Link | undefined {
  if (link === undefined || !URL.canParse(link)) return undefined;
  const url = new URL(link);
  // An address may have a sign-in in it, which is nobody else's.
  url.username = "";
  url.password = "";
  const { protocol, host, pathname, href } = url;
  if (protocol !== "https:" && protocol !== "http:") return undefined;
  const change: RegExpExecArray | null = host === "github.com" ? /^\/([^/]+\/[^/]+)\/(?:pull|issues)\/(\d+)/.exec(pathname) : null;
  const text: string = change ? `${change[1]}#${change[2]}` : `${host}${pathname === "/" ? "" : pathname}`;
  return { href, text: text.length > 60 ? `${text.slice(0, 59)}…` : text };
}

/** A title and a link as they are given, or a sentence about what is wrong with them. */
export function saidAbout({ title, link }: { title?: string | undefined; link?: string | undefined }): { title?: string; link?: string } {
  const words: string | undefined = title?.replace(/\s+/g, " ").trim();
  if (words !== undefined && words.length > 120) throw new Mistake(`A run's title is at most 120 letters, and this one has ${words.length}.`);
  if (link && linkOf(link) === undefined) throw new Mistake(`A run's link is a web address such as https://github.com/acme/shop/pull/812, not "${link}".`);
  return { ...(words && { title: words }), ...(link && { link: linkOf(link)!.href }) };
}
