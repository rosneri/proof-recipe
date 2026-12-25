import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { Mistake } from "../mistake.js";
import { runsIn } from "../runs.js";
import type { Flag } from "./args.js";
import { configAt, configFrom, NoConfig } from "./home.js";

/** For the commands that take a run by themselves. */
export const configFlag: Flag = { name: "config", short: "c", takes: "<file>", says: "The config whose runs are meant, when there are several" };

/** The words of a config that count, one by one: each text in quotes is one, and comments are none. */
function wordsOf(source: string): string[] {
  return [...source.matchAll(/\/\/[^\n]*|\/\*[^]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\\.|[\w$]+|\S/g)].map(([word]) => word).filter((word) => !/^\/[/*]/.test(word));
}

/** What the reporter is told about `out` in a config: a text, or undefined for what only a run can work out. */
export function outsIn(source: string): (string | undefined)[] {
  const words: string[] = wordsOf(source);
  const bare = (word: string | undefined): string | undefined => (/^(["'`])[^$\\]*\1$/.test(word ?? "") ? word!.slice(1, -1) : undefined);
  return words.flatMap((word, at) => {
    if (bare(word) !== "proof-recipe/reporter" || words[at + 1] !== "," || words[at + 2] !== "{") return [];
    let deep = 0;
    for (let index = at + 2; index < words.length; index += 1) {
      const each: string = words[index]!;
      if (/^[{[(]$/.test(each)) deep += 1;
      else if (/^[}\])]$/.test(each) && (deep -= 1) === 0) return [];
      else if (deep === 1 && (each === "out" || bare(each) === "out") && /^[{,]$/.test(words[index - 1]!)) return [words[index + 1] === ":" && /^[,}]$/.test(words[index + 3] ?? "") ? bare(words[index + 2]) : undefined];
    }
    return [];
  });
}

/** Where the config itself says that runs go. */
function outIn(config: string): string | undefined {
  const outs = new Set(outsIn(readFileSync(config, "utf8")));
  const [out] = outs;
  if (outs.size === 0 || (outs.size === 1 && out !== undefined)) return out === undefined ? undefined : resolve(dirname(config), out);
  if (process.env.PROOF_OUT) return undefined;
  throw new Mistake(`${relative(process.cwd(), config)} works out where runs go (its reporter's "out"), and only a run knows what comes of it. Say it here with PROOF_OUT.`);
}

/** Where runs go: where the config or PROOF_OUT says, or else beside the config. */
export function runsFolder(asked?: string): string {
  let config: string | undefined;
  try {
    config = asked === undefined ? configFrom(process.cwd()) : configAt(asked, process.cwd());
  } catch (error) {
    if (!(error instanceof NoConfig) && !process.env.PROOF_OUT) throw error;
  }
  const out: string | undefined = config && outIn(config);
  if (out !== undefined) return out;
  if (process.env.PROOF_OUT) return resolve(process.env.PROOF_OUT);
  return config === undefined ? resolve("out") : join(dirname(config), "out");
}

/** The folder of the newest run, when there is one. */
export function newestRun(config?: string): string | undefined {
  // One that was cut off before its first proof ended has no player.
  return runsIn(runsFolder(config)).find(({ folder }) => existsSync(join(folder, "index.html")))?.folder;
}
