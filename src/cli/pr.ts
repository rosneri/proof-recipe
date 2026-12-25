import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { Browser } from "@playwright/test";
import { linkOf } from "../about.js";
import { contentsText, isUnsafe, megabytes } from "../contents.js";
import { cardOf, exportWithin, pictureOf, recordingsOf, type Exported } from "../export.js";
import { exits, Mistake } from "../mistake.js";
import { named, noneNamed } from "../named.js";
import { commentOf, inOrder, withoutClips, type OnPullRequest } from "../pull-request.js";
import { counted } from "../result.js";
import type { ProofRun, ProvenFlow } from "../types.js";
import { lookedOver, playerPage } from "../update.js";
import { readArgs, type Command } from "./args.js";
import { browserForVideos } from "./export.js";
import { newestRun, runsFolder } from "./runs.js";

/** Getting a proof onto a pull request: one command makes what is posted, and the next one posts it. */

const though = { name: "although-unsafe", takes: "<why>", says: "Go on with a player that is not safe to send, and say in words why that is all right. The comment says it too" };

export const prCommand: Command = {
  name: "pr",
  usage: "[<player>] [options]",
  says: "Makes what a pull request needs: a clip of the proofs and a short summary. Nothing is sent. Without a player, it takes the newest run.",
  flags: [
    { name: "flow", takes: "<name>", many: true, says: "Only this proof: its title, its flow, its variation, or a part of one; can be given again" },
    { name: "player-at", takes: "<address>", says: "Where the full player can be opened, when you have put it somewhere" },
    { name: "clips", takes: "<number>", says: "How many proofs get a clip, those that failed first; 3 when left out" },
    though,
  ],
  examples: ["proof-recipe pr", 'proof-recipe pr --flow "pay with a card"', "proof-recipe post 812"],
  more: ["It writes comment.md and the clips to pull-request/ in the run's folder. Read it, change it if you like, and post it", "with: proof-recipe post <pull request>"],
};

export const postCommand: Command = {
  name: "post",
  usage: "[<pull request>] [<player>]",
  says: "Posts what `pr` made on a pull request, as a comment with the clips in it. It needs GitHub's own command, gh. Without a pull request, it takes the open one of this branch.",
  flags: [],
  examples: ["proof-recipe post 812", "proof-recipe post https://github.com/acme/shop/pull/812 path/to/player"],
};

/** GitHub takes 10 MB, counted either way, from an account that doesn't pay. */
const mostForClip = 9_800_000;

/** What was made, for the command that posts it. */
interface Made {
  /** The player it was made from, as it was then. */
  player: string;
  clips: { file: string; picture: string }[];
}

function printOf(page: string): string {
  return createHash("sha256").update(readFileSync(page)).digest("hex");
}

function madeFolder(page: string): string {
  return basename(page) === "index.html" ? join(dirname(page), "pull-request") : join(dirname(page), `${basename(page).replace(/\.html?$/i, "")}-pull-request`);
}

function chosenPlayer(name: string | undefined, command: string): string {
  const player: string | undefined = name ?? newestRun();
  if (player === undefined) throw new Mistake(`There is no run in ${relative(process.cwd(), runsFolder()) || "."} yet. Say which player: proof-recipe ${command}`);
  return playerPage(player);
}

/** Refuses a player that holds a secret, or that nobody can say it of, unless someone says why it may be sent. */
function mayBeSent(run: ProofRun, because: string | undefined): void {
  if (because !== undefined) return;
  const how = `If you have looked and it may be sent, say why: --${though.name} "<why>"`;
  if (isUnsafe(run)) throw new Mistake(`This player is not safe to send, and neither is anything made from it. ${how}`, exits.unsafe);
  const before: ProvenFlow[] = run.flows.filter((flow) => flow.events.length > 0 && flow.carries === undefined);
  if (before.length > 0) {
    const shaped: number = before.flatMap((flow) => (flow.lookLike ?? []).filter((each) => !each.harmless)).length;
    throw new Mistake(`${before.length === 1 ? "A proof" : `${before.length} proofs`} in this player ${before.length === 1 ? "was" : "were"} made before 1.0.0, so nobody knows who was signed in, or whether a password shows${shaped > 0 ? ", and something in it is shaped like a token" : ""}. Record it again, or watch it to the end. ${how}`, exits.unsafe);
  }
}

/** Where a reader finds the player, in words when it has no address. */
function whereOf(asked: string | undefined, page: string): string {
  if (asked !== undefined) {
    const link = linkOf(asked);
    if (link === undefined) throw new Mistake(`--player-at is a web address, not "${asked}".`);
    return link.href;
  }
  const { GITHUB_ACTIONS, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  if (GITHUB_ACTIONS === "true" && GITHUB_RUN_ID) return `among the files (artifacts) of [this run](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}), when the workflow keeps it.`;
  return `one file, \`${basename(page) === "index.html" ? `${basename(dirname(page))}/index.html` : basename(page)}\`, ${megabytes(readFileSync(page).length)}. Ask whoever posted this for it.`;
}

export async function pr(typed: string[]): Promise<number> {
  const { names, flags } = readArgs(typed, prCommand);
  if (names.length > 1) throw new Mistake(`One player at a time, not ${names.length}. To take one proof of it, use --flow.`);
  const most = Number(flags.get("clips")?.at(-1) ?? 3);
  if (!Number.isInteger(most) || most < 0 || most > 20) throw new Mistake(`--clips is a number from 0 to 20, not "${flags.get("clips")!.at(-1)}".`);
  const page: string = chosenPlayer(names[0], "pr path/to/player");
  const run: ProofRun = lookedOver(page);
  const player: string = whereOf(flags.get("player-at")?.at(-1), page);
  const because: string | undefined = flags.get(though.name)?.at(-1);
  // What it carries comes first, also when it is then refused.
  process.stdout.write(`${relative(process.cwd(), page) || page}\n${contentsText(run)}\n\n`);
  mayBeSent(run, because);

  const latest: ProvenFlow[] = counted(run.flows);
  const asked: string[] | undefined = flags.get("flow");
  for (const each of asked ?? []) if (named(latest, each).length === 0) throw new Mistake(noneNamed(latest, each));
  const flows: ProvenFlow[] = inOrder(asked ? latest.filter((flow) => asked.some((each) => named(latest, each).includes(flow))) : latest);
  const folder: string = madeFolder(page);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });

  const filmed: ProvenFlow[] = flows.filter((flow) => flow.video !== undefined).slice(0, most);
  const proofs: OnPullRequest[] = flows.map((flow) => ({ flow }));
  const made: Made = { player: printOf(page), clips: [] };
  const browser: Browser | undefined = filmed.length > 0 ? await browserForVideos() : undefined;
  try {
    for (const proof of proofs) {
      const recordings = recordingsOf(page, proof.flow);
      if (!filmed.includes(proof.flow) || recordings.size === 0) continue;
      const clip: Exported = await exportWithin(browser!, proof.flow, recordings, mostForClip, cardOf(run, proof.flow));
      const name: string = basename(proof.flow.video!).replace(/\.\w+$/, "");
      proof.clip = `${name}.${clip.kind}`;
      writeFileSync(join(folder, proof.clip), clip.video);
      const picture = `${name}.png`;
      writeFileSync(join(folder, picture), await pictureOf(browser!, proof.flow, recordings, { width: 1280, height: 720, ...cardOf(run, proof.flow) }));
      made.clips.push({ file: proof.clip, picture });
      process.stdout.write(`Clip: ${proof.clip}, ${Math.round(clip.length)} s, ${megabytes(clip.video.length)}${clip.why ? `. It is a WebM, because ${clip.why}` : ""}\n`);
    }
  } finally {
    await browser?.close();
  }
  const left: number = flows.filter((flow) => flow.video !== undefined).length - made.clips.length;
  if (left > 0) process.stdout.write(`${left} more ${left === 1 ? "proof has" : "proofs have"} no clip here. Name the ones that matter with --flow, or ask for more with --clips.\n`);
  writeFileSync(join(folder, "comment.md"), commentOf(run, proofs, { player, ...(because !== undefined && { unsafeBecause: because }) }));
  writeFileSync(join(folder, "made.json"), JSON.stringify(made, null, 2));
  const name: string = relative(process.cwd(), folder) || folder;
  process.stdout.write(`Summary: ${join(name, "comment.md")}\nNothing is sent yet. Read it, then: proof-recipe post <pull request>${names[0] === undefined ? "" : ` ${/\s/.test(names[0]) ? `"${names[0]}"` : names[0]}`}\n`);
  return exits.proved;
}

interface Said {
  ok: boolean;
  out: string;
  error: string;
}

function gh(args: string[]): Said {
  const { status, stdout, stderr, error } = spawnSync("gh", args, { encoding: "utf8", env: { ...process.env, GH_PROMPT_DISABLED: "1" } });
  if (error) throw new Mistake(`GitHub's command, gh, could not be started (${error.message}). Install it from https://cli.github.com, or post comment.md by hand and drag the clips into it.`);
  return { ok: status === 0, out: stdout.trim(), error: (stderr.trim() || stdout.trim()).split("\n")[0] ?? "" };
}

/** The first version of gh that can attach a file. */
function canAttach(version: string): boolean {
  const [, major = 0, minor = 0] = (/(\d+)\.(\d+)/.exec(version) ?? []).map(Number);
  return major > 2 || (major === 2 && minor >= 99);
}

interface PullRequest {
  /** "acme/shop", or gh's own words for the repo of this folder. */
  repo: string;
  number: string;
}

function pullRequestOf(asked: string | undefined): PullRequest {
  const here = "{owner}/{repo}";
  if (asked === undefined) {
    const found: Said = gh(["api", `repos/${here}/pulls?state=open&head={owner}:{branch}`, "--jq", ".[0].number // empty"]);
    if (!found.ok) throw new Mistake(`GitHub was asked for this branch's pull request, and said: ${found.error}\nSay which one: proof-recipe post <number or address>`);
    if (found.out === "") throw new Mistake("This branch has no open pull request. Say which one: proof-recipe post <number or address>");
    return { repo: here, number: found.out };
  }
  const [, repo, number] = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(asked) ?? [];
  if (repo && number) return { repo, number };
  const [, plain] = /^#?(\d+)$/.exec(asked) ?? [];
  if (plain) return { repo: here, number: plain };
  throw new Mistake(`A pull request is its number or its address on GitHub, not "${asked}".`);
}

/** The address of the comment gh says it wrote. */
function commentAt(said: Said): string | undefined {
  return /https:\/\/\S+#issuecomment-\d+/.exec(`${said.out}\n${said.error}`)?.[0];
}

export function post(typed: string[]): number {
  const { names } = readArgs(typed, postCommand);
  if (names.length > 2) throw new Mistake(`Say one pull request, and one player if it isn't the newest: proof-recipe post ${postCommand.usage}`);
  // One word that is a file or a folder is a player.
  const isPlayer: boolean = names.length === 1 && !/^#?\d+$/.test(names[0]!) && existsSync(resolve(names[0]!));
  const [asked, player] = isPlayer ? [undefined, names[0]] : names;
  const page: string = chosenPlayer(player, "post <pull request> path/to/player");
  const folder: string = madeFolder(page);
  const again = `proof-recipe pr${player === undefined ? "" : ` ${player}`}`;
  if (!existsSync(join(folder, "comment.md")) || !existsSync(join(folder, "made.json"))) throw new Mistake(`Nothing is made for a pull request from this player yet: ${again}`);
  const made = JSON.parse(readFileSync(join(folder, "made.json"), "utf8")) as Made;
  if (made.player !== printOf(page)) throw new Mistake(`The player has changed since the clips were made. Make them again: ${again}`);
  const to: PullRequest = pullRequestOf(asked);
  const comment: string = readFileSync(join(folder, "comment.md"), "utf8");
  const clips = made.clips.filter((clip) => comment.includes(`](./${clip.file})`));

  const attach = (files: string[], body: string): Said => {
    const written: string = join(folder, ".posting.md");
    writeFileSync(written, body);
    try {
      return gh(["pr", "comment", to.number, ...(to.repo.startsWith("{") ? [] : ["--repo", to.repo]), "--body-file", written, ...files.flatMap((file) => ["--attach", join(folder, file)])]);
    } finally {
      rmSync(written, { force: true });
    }
  };
  const done = (at: string): number => {
    process.stdout.write(`Posted: ${at}\n`);
    return exits.proved;
  };

  let refused = "";
  if (clips.length > 0) {
    const version: string = gh(["--version"]).out.split("\n")[0]!;
    if (!canAttach(version)) refused = `${version.replace(/ \(.*/, "")} can't attach files, and 2.99 can`;
    else {
      const whole: Said = attach(clips.map((clip) => clip.file), comment);
      const at: string | undefined = commentAt(whole);
      if (at && whole.ok) return done(at);
      refused = whole.error;
      if (at) {
        // Written, but not all of it was taken. Another comment would say it all twice.
        process.stdout.write(`Posted: ${at}\nGitHub did not take every clip: ${refused}\nEdit the comment and drag in: ${clips.map((clip) => join(folder, clip.file)).join(", ")}\n`);
        return exits.proved;
      }
      const pictured: Said = attach(clips.map((clip) => clip.picture), clips.reduce((text, clip) => text.replace(`](./${clip.file})`, `](./${clip.picture})`), comment));
      const picturedAt: string | undefined = commentAt(pictured);
      if (picturedAt) {
        process.stdout.write(`Posted with a picture in place of each clip: ${picturedAt}\nGitHub did not take the clips: ${refused}\nEdit the comment and drag in: ${clips.map((clip) => join(folder, clip.file)).join(", ")}\n`);
        return exits.proved;
      }
    }
  }
  const body: string = withoutClips(comment, clips.map((clip) => clip.file));
  const plain: Said = gh(["api", `repos/${to.repo}/issues/${to.number}/comments`, "-f", `body=${body}`, "--jq", ".html_url"]);
  if (!plain.ok) throw new Mistake(`GitHub did not take the comment: ${plain.error}\nTo post it by hand, paste ${join(folder, "comment.md")} and drag the clips beside it into it.`);
  if (clips.length === 0) return done(plain.out);
  process.stdout.write(`Posted without the clips: ${plain.out}\nThey could not be attached: ${refused}\nEdit the comment and drag in: ${clips.map((clip) => join(folder, clip.file)).join(", ")}\n`);
  return exits.proved;
}
