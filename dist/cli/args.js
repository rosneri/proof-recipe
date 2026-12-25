import { didYouMean, Mistake } from "../mistake.js";
/** Playwright's own options: those with a value after them, and those without one. */
const withValue = ["--global-timeout", "--grep", "-g", "--grep-invert", "-G", "--max-failures", "--output", "--repeat-each", "--reporter", "--retries", "--shard", "--test-list", "--test-list-invert", "--timeout", "--trace", "--tsconfig", "--workers", "-j", "--project"];
const alone = ["--debug", "--fail-on-flaky-tests", "--forbid-only", "--fully-parallel", "--headed", "--ignore-snapshots", "--last-failed", "--list", "--no-deps", "--only-changed", "--pass-with-no-tests", "--quiet", "--ui", "--update-snapshots", "-u", "-x"];
/** The words after `--`, which go to Playwright as they are, but with `--reporter` and its value in one. */
function joined(words) {
    const at = words.indexOf("--reporter");
    return at < 0 || at === words.length - 1 ? words : [...words.slice(0, at), `--reporter=${words[at + 1]}`, ...words.slice(at + 2)];
}
/** Reads what was typed after a command's name. Of an option given twice, the last counts. With `playwright`, Playwright's own options may be among it. */
export function readArgs(typed, { name: command, flags }, playwright = false) {
    const given = { names: [], flags: new Map(), passed: [] };
    // `pnpm run prove -- x` hands the two dashes on.
    const args = typed[0] === "--" ? typed.slice(1) : [...typed];
    while (args.length > 0) {
        const arg = args.shift();
        if (arg === "--") {
            if (playwright)
                given.passed.push(...joined(args.splice(0)));
            else
                given.names.push(...args.splice(0));
            break;
        }
        if (!arg.startsWith("-") || arg === "-") {
            given.names.push(arg);
            continue;
        }
        // -j4 is -j 4.
        const [, option = arg, inside] = /^(-[a-zA-Z])([^=][^]*)$/.exec(arg) ?? /^(--?[^=]+)(?:=([^]*))?$/.exec(arg) ?? [];
        const flag = flags.find((each) => option === `--${each.name}` || (each.short !== undefined && option === `-${each.short}`));
        const valueOf = (takes) => {
            const value = inside ?? args.shift();
            if (value === undefined || value.trim() === "" || (inside === undefined && value.startsWith("--")))
                throw new Mistake(`${option} needs a value: ${option} ${takes}`);
            return value;
        };
        if (flag) {
            const already = given.flags.get(flag.name) ?? [];
            if (flag.takes === undefined && inside !== undefined)
                throw new Mistake(`${option} takes no value.`);
            given.flags.set(flag.name, [...already, flag.takes === undefined ? "" : valueOf(flag.takes)]);
        }
        else if (playwright && withValue.includes(option))
            given.passed.push(option.startsWith("--") ? `${option}=${valueOf("<value>")}` : option, ...(option.startsWith("--") ? [] : [valueOf("<value>")]));
        // The word after it is what to compare with, as Playwright reads it.
        else if (playwright && arg === "--only-changed" && args[0] !== undefined && !args[0].startsWith("-"))
            given.passed.push(`${arg}=${args.shift()}`);
        else if (playwright && alone.includes(option))
            given.passed.push(/^(-u|--update-snapshots)$/.test(arg) && /^(all|changed|missing|none)$/.test(args[0] ?? "") ? `--update-snapshots=${args.shift()}` : arg);
        else {
            const known = [...flags.filter((each) => !each.old).map((each) => `--${each.name}`), ...(playwright ? [...withValue, ...alone] : [])];
            throw new Mistake(`${command} has no option ${option}.${didYouMean(option, known)} See: proof-recipe ${command} --help`);
        }
    }
    return given;
}
export function helpOf({ name, usage, says, flags, examples, more = [] }) {
    const shown = flags.filter((each) => !each.old).map((each) => ({ left: `${each.short ? `-${each.short}, ` : ""}--${each.name}${each.takes ? ` ${each.takes}` : ""}`, right: each.says + (each.env ? ` (or ${each.env})` : "") }));
    const wide = Math.max(0, ...shown.map((each) => each.left.length));
    return [
        `proof-recipe ${name} ${usage}`.trim(),
        "",
        says,
        ...(shown.length > 0 ? ["", ...shown.map((each) => `  ${each.left.padEnd(wide)}  ${each.right}`)] : []),
        ...(more.length > 0 ? ["", ...more] : []),
        "",
        "Examples:",
        ...examples.map((each) => `  ${each}`),
        "",
    ].join("\n");
}
