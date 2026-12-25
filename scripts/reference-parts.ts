import { commands, endings } from "../src/cli/main.js";
import { variables } from "../src/settings.js";

/** The parts of docs/reference.md that the code knows better: every command, option, variable and ending. */

function row(cells: string[]): string {
  return `| ${cells.map((each) => each.replaceAll("|", "\\|")).join(" | ")} |`;
}

const parts: Record<string, () => string[]> = {
  commands: () =>
    commands.flatMap(({ name, usage, says, flags, more = [] }) => [
      `### \`proof-recipe ${`${name} ${usage}`.trim()}\``,
      "",
      says,
      "",
      ...(flags.some((each) => !each.old)
        ? [row(["Option", "What it does", "Or the variable"]), row(["---", "---", "---"]), ...flags.filter((each) => !each.old).map((each) => row([`${each.short ? `\`-${each.short}\`, ` : ""}\`--${each.name}${each.takes ? ` ${each.takes}` : ""}\``, each.says, each.env ? `\`${each.env}\`` : ""])), ""]
        : []),
      ...more.flatMap((each) => [each, ""]),
    ]),
  endings: () => [row(["It ends with", "When"]), row(["---", "---"]), ...endings.map(([code, means]) => row([`\`${code}\``, means])), ""],
  variables: () => [row(["Variable", "What it does"]), row(["---", "---"]), ...Object.entries(variables).map(([name, says]) => row([`\`${name}\``, says])), ""],
};

/** The page with those parts as the code has them now. */
export function withParts(page: string): string {
  return Object.entries(parts).reduce((text, [name, lines]) => {
    const [start, end] = [`<!-- ${name} -->`, `<!-- end of ${name} -->`];
    const from: number = text.indexOf(start);
    const until: number = text.indexOf(end);
    if (from === -1 || until === -1) throw new Error(`docs/reference.md has no place for its ${name}.`);
    return `${text.slice(0, from + start.length)}\n${lines().join("\n")}${text.slice(until)}`;
  }, page);
}
