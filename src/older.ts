import { addressRule } from "./address.js";
import { everyText } from "./hidden.js";
import { findShaped, placesOf, readable, unescaped } from "./search.js";
import type { PlayerData } from "./player.js";
import type { Found, ProvenFlow } from "./types.js";

/** Brings a player made before 1.0.0 as far as it can be brought: it can't be recorded again here. */

const still =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'\">";

function escaped(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

/** A saved page as a still: no script, no hidden field, no comment, and links that hold nothing and lead nowhere. */
export function stillPage(html: string): string {
  // An attribute only scripts read can hold anything. One the page's styles go by stays.
  const styled = new Set([...html.matchAll(/[[(]\s*(data-[\w-]+)/g)].map((each) => each[1]!.toLowerCase()));
  const clean: string = html
    .replace(/url\(\s*(?:"|'|&quot;)?https?:[^)]*\)/gi, "none")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|noscript)\b[\s\S]*?<\/\1\s*>/gi, "")
    // A tag can hold ">" inside its quotes: a frame's whole page is one attribute.
    .replace(/<[a-z](?:"[^"]*"|'[^']*'|[^>"'])*>/gi, (tag) => {
      if (/^<(script|base|meta\s+http-equiv)\b/i.test(tag) || /^<input\b[^]*\stype="?hidden\b/i.test(tag)) return "";
      return tag
        .replace(/\s(data-[\w-]+)(?:=("[^"]*"|'[^']*'|[^\s>]+))?/gi, (all, name: string) => (styled.has(name.toLowerCase()) || name.startsWith("data-proof") ? all : ""))
        .replace(/\s(on\w+|ping|action|formaction|target)=("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/(<(?:a|area)\b[^>]*?)\s(?:xlink:)?href=("[^"]*"|'[^']*'|[^\s>]+)/gi, '$1 href="#proof-still"')
        .replace(/\ssrcdoc="([^"]*)"/gi, (_, inner: string) => ` srcdoc="${escaped(stillPage(unescaped(inner)))}"`);
    });
  return /<head[^>]*>/i.test(clean) ? clean.replace(/<head[^>]*>/i, (head) => `${head}${still}`) : `${still}${clean}`;
}

/** Changes what is written in a drawing and leaves the pictures in it. */
function outsidePictures(svg: string, change: (text: string) => string): string {
  return svg.split(/(data:[\w/+.-]+;base64,[A-Za-z0-9+/=]*)/).map((part, at) => (at % 2 === 1 ? part : change(part))).join("");
}

export const madeBefore = "Made before honest results: run it again to know. Its recording and pictures could not be cleaned, nor values that should have been masked.";

/** The same player with its proofs marked, its addresses cleaned and its saved pages made still. */
export function broughtUp(player: PlayerData): PlayerData {
  if (player.run.madeWith !== undefined) return player;
  const rule = addressRule();
  const pages = player.pages.map(({ file, html }) => ({ file, html: stillPage(html) }));
  const pageOf = new Map(pages.map(({ file, html }) => [file, html]));
  const { flows, ...rest } = player.run;
  return {
    ...player,
    pages,
    diagrams: player.diagrams.map(({ sequence, pages: map }) => ({ sequence: outsidePictures(sequence, rule), pages: outsidePictures(map, rule) })),
    run: {
      ...everyText(rest, rule),
      flows: flows.map((flow) => {
        const clean: ProvenFlow = everyText(flow, rule);
        const saved = clean.events.flatMap((event) => (event.html === undefined ? [] : [{ text: readable(pageOf.get(event.html) ?? ""), where: `the page saved at ${event.at.toFixed(1)} s` }]));
        const lookLike: Found[] = findShaped([...placesOf(clean), ...saved]);
        return { ...clean, old: true as const, note: madeBefore, searched: "shapes" as const, ...(lookLike.length > 0 && { lookLike }) };
      }),
    },
  };
}
