import { linkOf, type Link } from "./about.js";
import { Mistake } from "./mistake.js";
import { beforeOf, changesOf, type Changes } from "./changes.js";
import { clockOf, failedAt, type Clock } from "./clock.js";
import { contentsOf, isUnsafe } from "./contents.js";
import { pagesOf, pagesSvg, sequenceOf, sequenceSvg } from "./diagram.js";
import type { InlinedPage, InlinedVideo } from "./media.js";
import { canvasFilmSource } from "./page/canvas-film.js";
import { compareSource } from "./page/compare.js";
import { deckSource } from "./page/deck.js";
import { partsSource } from "./page/parts.js";
import { escaped, plainOf } from "./page/plain.js";
import { proofSource } from "./page/proof.js";
import { shellSource } from "./page/shell.js";
import { style } from "./page/style.js";
import type { InlinedPicture } from "./pictures.js";
import { reelSource } from "./reel-view.js";
import { counted, headlinesOf, isKept, saidOf, withoutRetries, type Said } from "./result.js";
import { runFormat, type ProofRun, type ProvenFlow, type RunStamp } from "./types.js";
import { notKnown, shortVersionText, whereText, versionText } from "./version.js";

/**
 * The player: one page that carries a whole run. It is read from the top, so what comes first is
 * small: the result in plain words, then what the page needs to work, then its script. The heavy
 * parts (pictures, saved pages, recordings) follow, each on its own, and are read when needed.
 */

const script: string = [canvasFilmSource, reelSource, partsSource, deckSource, compareSource, proofSource, shellSource].join("\n");

/** The page of a run. What `inside` holds plays from the one file, and the rest from files beside it. */
export function playerOf(run: ProofRun, inside: Partial<Omit<PlayerData, "run">> = {}): string {
  return pageOf(playerDataOf(run, inside));
}

export function playerDataOf(run: ProofRun, { media = [], pages = [], pictures = [], theme }: Partial<Omit<PlayerData, "run">> = {}): PlayerData {
  return { run, pages, media, pictures, ...(theme !== undefined && { theme }) };
}

/** Everything a player page carries. */
export interface PlayerData {
  run: ProofRun;
  pages: InlinedPage[];
  media: InlinedVideo[];
  pictures: InlinedPicture[];
  /** CSS after the player's own, from the theme it was made with. */
  theme?: string;
}

/** Each flow's diagrams as SVG. They name their pictures, and the page puts them in. */
function diagramsOf(run: ProofRun): { sequence: string; pages: string }[] {
  return run.flows.map((flow, index) => {
    const lanes = pagesOf(flow);
    const images: Record<string, string> = {};
    for (const node of lanes.flatMap((lane) => lane.nodes)) {
      if (node.shot) images[node.shot] = node.shot;
    }
    return { sequence: sequenceSvg(sequenceOf(flow), `s${index}`), pages: pagesSvg(lanes, images, `p${index}`) };
  });
}

/** Things that stand in several places, kept once: the list of them, and what to write in each place. */
class Once {
  readonly all: string[] = [];
  private readonly places = new Map<string, number>();

  place(data: string): number {
    const known: number | undefined = this.places.get(data);
    if (known !== undefined) return known;
    this.places.set(data, this.all.length);
    return this.all.push(data) - 1;
  }
}

/** A picture or font inside a saved page, long enough to be worth keeping once. */
const heavy = /data:[\w/+.-]+;base64,[A-Za-z0-9+/=]{200,}/g;
const stored = /proof-stored:(\d+);/g;

function json(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

/** A player can come from anyone. Nothing encoded has a "<" in it, so one that does can't close its script. */
function inert(encoded: string): string {
  return encoded.includes("<") ? encoded.replaceAll("<", "") : encoded;
}

const themeOpens = '<style id="theme">';

/** Reads the data back out of a built player, so it can be edited without its run folder. */
export function readPlayer(html: string): PlayerData {
  /** The text of a data script, or undefined when there is none. */
  function script(attributes: string): string | undefined {
    const open = `<script type="${attributes}>`;
    const start: number = html.indexOf(open);
    if (start === -1) return undefined;
    const end: number = html.indexOf("</script>", start);
    return end === -1 ? undefined : html.slice(start + open.length, end);
  }
  function read<T>(id: string): T | undefined {
    const found: string | undefined = script(`application/json" id="${id}"`);
    try {
      return found === undefined ? undefined : (JSON.parse(found) as T);
    } catch {
      throw new Mistake("This player is damaged: its data can't be read. Make it again, or take another copy.");
    }
  }
  const run = read<ProofRun>("run");
  if (run === undefined) throw new Mistake('Not a proof player: it has no "run" data.');
  if ((run.format ?? 0) > runFormat) throw new Mistake(`This player was made by a newer proof-recipe (${run.madeWith ?? "unknown"}). Update yours to read it.`);
  const about = read<{ pictures: Record<string, number>; media: string[]; pages: string[] }>("about");
  if (about === undefined) return readOlder(run, read);

  const kept = new Map<number, string>();
  const at = (index: number): string => {
    if (!kept.has(index)) kept.set(index, script(`text/plain" data-stored="${index}"`) ?? "");
    return kept.get(index)!;
  };
  const themed: number = html.indexOf(themeOpens);
  return {
    run,
    ...(themed !== -1 && { theme: html.slice(themed + themeOpens.length, html.indexOf("</style>", themed)) }),
    pages: about.pages.flatMap((file) => {
      const page: string | undefined = script(`application/json" data-page="${escaped(file)}"`);
      return page === undefined ? [] : [{ file, html: (JSON.parse(page) as string).replace(stored, (_, index: string) => at(Number(index))) }];
    }),
    media: about.media.flatMap((file) => {
      const base64: string | undefined = script(`text/plain" data-film="${escaped(file)}"`);
      return base64 === undefined ? [] : [{ file, base64 }];
    }),
    pictures: Object.entries(about.pictures).map(([file, index]) => ({ file, data: at(index) })),
  };
}

/** A player from before 1.1.0, which kept each kind of thing in one list. */
function readOlder(run: ProofRun, read: <T>(id: string) => T | undefined): PlayerData {
  const kept: string[] = read<string[]>("stored") ?? [];
  const pages = read<InlinedPage[]>("pages");
  const media = read<InlinedVideo[]>("media");
  if (pages === undefined || media === undefined) throw new Mistake("Not a proof player: its recordings or pages are missing.");
  return {
    run,
    pages: pages.map(({ file, html: page }) => ({ file, html: page.replace(stored, (_, at: string) => kept[Number(at)] ?? "") })),
    media,
    pictures: Object.entries(read<Record<string, number>>("pictures") ?? {}).map(([file, at]) => ({ file, data: kept[at] ?? "" })),
  };
}

/** The day and time in words, for where no script turns it into the reader's own. */
function dayText(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return `${at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;
}

/** What the page is told about each flow, besides the run itself. */
interface About {
  said: Said;
  clock: Clock;
  /** Which events are a check's failed tries before it held. They don't count. */
  retried: number[];
  failedAt?: string;
  /** Its place in the list of wheres, and when it ran. */
  where: number;
  at: string;
  /** From an earlier run of this folder. */
  kept?: true;
  again?: { command: string; version: string };
  /** What is different from its recording of the version before, when that is here too. */
  changes?: Omit<Changes, "lines">;
}

const signs: Record<Said["tone"], string> = { good: "✓", bad: "✕", none: "–" };

/** The run in a few words, what went wrong first: it is all a browser's tab has room for. */
function shortly(flows: ProvenFlow[]): { tone: Said["tone"]; text: string } {
  const said: Said[] = flows.map(saidOf);
  const failing: Said[] = said.filter((each) => each.fails);
  if (failing.length > 0) {
    const word: string = failing.every((each) => each.counted === "failed") ? "failed" : "not proved";
    return { tone: "bad", text: `${failing.length} of ${flows.length} ${word}` };
  }
  const good: number = said.filter((each) => each.tone === "good").length;
  return good === 0 ? { tone: "none", text: "Nothing proved" } : { tone: "good", text: `${good === flows.length ? "" : `${good} of `}${flows.length} proved` };
}

function iconOf(tone: Said["tone"]): string {
  const colour: string = { good: "#0b7a43", bad: "#c02a1d", none: "#56616a" }[tone];
  const line: string = { good: "M9 17l5 5 9-11", bad: "M10 10l12 12M22 10L10 22", none: "M9 16h14" }[tone];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${colour}"/><path d="${line}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`)}`;
}

/** The proof the page opens on, and the picture that says most about it: where it broke, or where it ended up. */
function openingOf(run: ProofRun, pictureAt: (file: string) => string | undefined): { flow: ProvenFlow; picture: string } | undefined {
  const flows: ProvenFlow[] = counted(run.flows);
  const flow: ProvenFlow | undefined = flows.find((each) => saidOf(each).fails) ?? flows[0];
  const shots = (flow?.events ?? []).filter((event) => event.shot !== undefined);
  const shot: string | undefined = (shots.filter((event) => event.kind === "fail").at(-1) ?? shots.filter((event) => event.kind === "check").at(-1) ?? shots.at(-1))?.shot;
  const picture: string | undefined = shot === undefined ? undefined : pictureAt(shot);
  return flow && picture !== undefined ? { flow, picture } : undefined;
}

export function pageOf({ run, pages, media, pictures, theme }: PlayerData): string {
  const once = new Once();
  const shots: Record<string, number> = Object.fromEntries(pictures.map(({ file, data }) => [file, once.place(data)]));
  const slim: InlinedPage[] = pages.map(({ file, html }) => ({ file, html: html.replace(heavy, (data) => `proof-stored:${once.place(data)};`) }));
  const { now, kept } = headlinesOf(run);
  const others: number = run.otherFailures ?? 0;
  const versions: string[] = [...new Set(counted(run.flows).map((flow) => (flow.recorded ?? run).commit))].map((commit) => (commit === notKnown ? "one not known" : commit));
  const short = shortly(counted(run.flows).filter((flow) => kept === undefined || !isKept(flow, run)));
  // Good news about the newest run is not all of it when a proof kept beside it failed.
  const keptFailing: number = kept === undefined ? 0 : counted(run.flows).filter((flow) => isKept(flow, run) && saidOf(flow).fails).length;
  if (keptFailing > 0) Object.assign(short, { tone: "bad", text: `${short.text}, ${keptFailing} from earlier runs not` });
  const title = `${signs[short.tone]} ${short.text} · ${run.title ?? run.against}`;
  const link: Link | undefined = linkOf(run.link);
  const subject = run.title === undefined && link === undefined ? undefined : { ...(run.title !== undefined && { title: run.title }), ...(link && { link }) };

  const wheres = new Once();
  const flows: About[] = run.flows.map((flow) => {
    const at: RunStamp = flow.recorded ?? run;
    const failed: string | undefined = failedAt(flow);
    const counting = new Set(withoutRetries(flow.events));
    const before: ProvenFlow | undefined = flow.triedAgain ? undefined : beforeOf(run.flows, flow);
    const { lines: _, ...changes } = before === undefined ? { lines: [] } : changesOf(before, flow);
    return {
      said: saidOf(flow),
      clock: clockOf(flow),
      retried: flow.events.flatMap((event, index) => (counting.has(event) ? [] : [index])),
      ...(failed !== undefined && { failedAt: failed }),
      ...("said" in changes && { changes }),
      where: wheres.place(whereText(at, shortVersionText(at))),
      at: at.startedAt,
      ...(!flow.before && isKept(flow, run) && kept !== undefined && { kept: true as const }),
      ...(flow.again !== undefined && { again: { command: flow.again, version: `It ran against ${whereText(at)}${run.madeWith ? `, with proof-recipe ${run.madeWith}` : ""}.` } }),
    };
  });
  const headline: string = kept === undefined ? now : `${now} · from earlier runs: ${kept}`;
  const about = { ...(subject && { subject }), headline, short: short.text, tone: short.tone, title, flows, where: wheres.all, diagrams: diagramsOf(run), pictures: shots, pages: slim.map(({ file }) => file), media: media.map(({ file }) => file) };

  const contents = contentsOf(run);
  const unsafe: boolean = isUnsafe(run);
  const list = (texts: string[], className: string): string => texts.map((each) => `<li class="${className}">${escaped(each)}</li>`).join("");
  const opening = openingOf(run, (file) => (shots[file] === undefined ? undefined : once.all[shots[file]]));

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escaped(title)}</title>
<link rel="icon" href="${iconOf(short.tone)}">
<style>${style}</style>${theme === undefined ? "" : `${themeOpens}${inert(theme)}</style>`}</head><body>
<nav id="topbar" aria-label="Proofs" hidden></nav>
<header><h1>${escaped(headline)}</h1>${subject ? `
<p class="subject">${[...(subject.title === undefined ? [] : [`<b>${escaped(subject.title)}</b>`]), ...(link ? [`<a href="${escaped(link.href)}" target="_blank" rel="noopener noreferrer">${escaped(link.text)}</a>`] : [])].join(" · ")}</p>` : ""}
<p class="mute">${escaped(whereText(run))} · <time datetime="${escaped(run.startedAt)}">${escaped(dayText(run.startedAt))}</time></p>${versions.length > 1 ? `
<p>These proofs are of ${versions.length} versions of the app: ${escaped(versions.join(", "))}. Each says which.</p>` : ""}
</header>
<div class="filenote">${unsafe ? `
<p class="bad unsafe">✕ Not safe to send: a secret of the run is in this file. What it is stands at the end of this page.</p>` : ""}${run.unfinished ? `
<p class="bad">This run has not finished: ${run.unfinished.done} of ${run.unfinished.of} tests had ended when this was written.</p>` : ""}${kept === undefined ? "" : `
<p class="mute">Kept from earlier runs: ${escaped(kept)}</p>`}${others > 0 ? `
<p class="mute">${others} other ${others === 1 ? "test" : "tests"} of the same run failed. ${others === 1 ? "It doesn't" : "They don't"} use proof, so nothing of ${others === 1 ? "it" : "them"} is here.</p>` : ""}</div>
<noscript><style>.noscripts{animation:none!important}</style></noscript>
<p class="noscripts">The recordings don't play here, because this place runs no scripts. Download this file and open it in a browser to watch them.</p>
<main id="flows">${plainOf(run.flows, opening)}</main>
<footer><details class="carries"${unsafe ? " open" : ""}><summary>What this file carries: ${escaped(contents.size)}${contents.warnings.length > 0 ? ` · ${contents.warnings.length} to look at` : ""}</summary><ul>${list(contents.bad, "bad")}${list(contents.warnings, "warn")}${list(contents.facts, "")}</ul></details></footer>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="run">${json(run)}</script>
<script type="application/json" id="about">${json(about)}</script>
<script>{${script}
}</script>
${once.all.map((data, index) => `<script type="text/plain" data-stored="${index}">${inert(data)}</script>`).join("\n")}
${slim.map(({ file, html }) => `<script type="application/json" data-page="${escaped(file)}">${json(html)}</script>`).join("\n")}
${media.map(({ file, base64 }) => `<script type="text/plain" data-film="${escaped(file)}">${inert(base64)}</script>`).join("\n")}
</body></html>
`;
}
