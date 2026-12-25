import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { helpOf, readArgs } from "../src/cli/args.js";
import { configFrom, flowsOf, isCalled, nameOfFlow } from "../src/cli/home.js";
import { withScript } from "../src/cli/init.js";
import { commands, endings, main } from "../src/cli/main.js";
import { proveCommand } from "../src/cli/prove.js";
import { exits, nearest } from "../src/mistake.js";
import { named, nameOf, isNamed } from "../src/named.js";
import { almost, checkOptions, checkSettings, misspelt } from "../src/settings.js";
import type { ProvenFlow } from "../src/types.js";

let said: string;
let home: string;
const before: string = process.cwd();

beforeEach(() => {
  said = "";
  const write = (text: unknown): boolean => ((said += String(text)), true);
  vi.spyOn(process.stdout, "write").mockImplementation(write);
  vi.spyOn(process.stderr, "write").mockImplementation(write);
  home = mkdtempSync(join(tmpdir(), "command-"));
  process.chdir(home);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  process.chdir(before);
});

function put(path: string, text = ""): void {
  mkdirSync(dirname(join(home, path)), { recursive: true });
  writeFileSync(join(home, path), text);
}

/** One sentence or two, and never a stack. */
async function mistake(...typed: string[]): Promise<string> {
  said = "";
  expect(await main(typed)).toBe(exits.mistake);
  expect(said).not.toMatch(/\n\s+at /);
  return said;
}

describe("the command", () => {
  it("has help for itself and for each command, and says how it can end", async () => {
    expect(await main(["--help"])).toBe(0);
    for (const { name } of commands) expect(said).toContain(`  ${name}`);
    for (const [code] of endings) expect(said).toContain(`  ${code}  `);
    for (const command of commands) {
      said = "";
      expect(await main([command.name, "--help"])).toBe(0);
      expect(said).toBe(helpOf(command));
      for (const { name } of command.flags.filter((each) => !each.old)) expect(said).toContain(`--${name}`);
    }
  });

  it("answers a mistake in words, with what was probably meant", async () => {
    expect(await mistake("prov")).toContain("Did you mean prove?");
    expect(await mistake("prove", "--agianst", "x")).toContain("Did you mean --against?");
    expect(await mistake("prove", "--grep")).toContain("--grep needs a value");
    expect(await mistake("prove", "--commit", "a", "--commit", "b")).toContain("given twice");
    expect(await mistake("prove", "--video=yes")).toContain("takes no value");
    expect(await mistake("prove")).toContain("npx proof-recipe init");
    expect(await mistake("export", "--fps", "abc")).toContain("--fps is a number");
    expect(await mistake("export", "--size", "801x600")).toContain("even pixels");
    expect(await mistake("export")).toContain("There is no run in");
    expect(await mistake("search")).toContain("Say which player");
    expect(await mistake("search", "nowhere")).toContain("No proof player in");
    expect(await mistake("update", "a", "b", "c")).toContain("Say which player");
  });

  it("knows a flow by every name it prints for it, and a wrong one by the closest", async () => {
    put("proof/proof.config.ts", `export default { testDir: "./flows" }`);
    for (const name of ["checkout", "sign-in", "web/pay", "admin/pay"]) put(`proof/flows/${name}.proof.ts`);
    put("proof/other/not-ours.proof.ts");
    expect(await mistake("prove", "chekout")).toContain("Did you mean checkout?");
    expect(await mistake("prove", "sign")).toContain("Did you mean sign-in?");
    expect(said).toContain("There are: admin/pay, checkout, sign-in, web/pay\n");
    expect(await mistake("prove", "pay")).toContain('2 flows are called "pay": admin/pay, web/pay');
    const all: string[] = flowsOf(join(home, "proof/proof.config.ts"));
    for (const file of all) expect(all.filter((each) => isCalled(each, nameOfFlow(file, all)))).toEqual([file]);
  });

  it("refuses an address or deployment it can't use before anything runs", async () => {
    put("proof.config.ts", `export default { use: { baseURL: process.env.PROOF_BASE_URL ?? "http://127.0.0.1:9" }, projects: [{ name: "desktop" }] }`);
    put("a.proof.ts");
    expect(await mistake("prove", "--against", "my-staging")).toContain("set PROOF_MY_STAGING_URL");
    expect(await mistake("prove", "--base-url", "localhost:3000")).toContain("--base-url is an address");
    expect(await mistake("prove", "--project", "desktp")).toContain("Did you mean desktop?");
    expect(await mistake("prove", "--into", "nowhere")).toContain("No proof player");
  });
});

describe("the options of prove", () => {
  it("passes Playwright's own on, and keeps its own", () => {
    const { names, flags, passed } = readArgs(["--", "pay", "--headed", "--retries", "2", "--trace=on", "-g", "card", "--project", "a", "--project=b", "-j", "4", "--", "--anything"], proveCommand, true);
    expect(names).toEqual(["pay"]);
    expect(passed).toEqual(["--headed", "--retries=2", "--trace=on", "-j", "4", "--anything"]);
    expect(flags.get("grep")).toEqual(["card"]);
    expect(flags.get("project")).toEqual(["a", "b"]);
  });
});

describe("finding the config", () => {
  it("looks here, below, and above, and asks when there are two", () => {
    put("apps/shop/proof/proof.config.ts");
    put("apps/shop/src/x.ts");
    put("node_modules/other/proof.config.ts");
    const config: string = join(home, "apps/shop/proof/proof.config.ts");
    expect(configFrom(home)).toBe(config);
    expect(configFrom(join(home, "apps/shop/proof"))).toBe(config);
    mkdirSync(join(home, "apps/shop/proof/flows/web"), { recursive: true });
    expect(configFrom(join(home, "apps/shop/proof/flows/web"))).toBe(config);
    put("apps/admin/proof/proof.config.ts");
    expect(() => configFrom(home)).toThrow(/There are 2 proof folders here: apps\/admin\/proof, apps\/shop\/proof/);
  });
});

describe("init", () => {
  const packageText = `{\n    "name": "shop",\n    "scripts": {\n        "dev": "vite --port 4400"\n    },\n    "devDependencies": { "vite": "7" }\n}\n`;

  it("lists what it changes, changes only that, and leaves it at that with --dry-run", async () => {
    put("package.json", packageText);
    expect(await main(["init", "e2e/proof", "--dry-run"])).toBe(0);
    expect(existsSync(join(home, "e2e"))).toBe(false);
    expect(await main(["init", "e2e/proof"])).toBe(0);
    for (const file of ["e2e/proof/proof.config.ts", "e2e/proof/flows/first.proof.ts", "e2e/proof/.gitignore", "package.json"]) expect(said).toContain(file);
    expect(readFileSync(join(home, "package.json"), "utf8")).toBe(packageText.replace(`"scripts": {\n`, `"scripts": {\n        "prove": "proof-recipe prove",\n`));
    expect(readFileSync(join(home, "e2e/proof/proof.config.ts"), "utf8")).toContain('"http://localhost:4400"');
    expect(await mistake("init", "e2e/proof")).toContain("is there already");
  });

  it("leaves a prove script of their own alone, and the lines .gitignore has", async () => {
    put("package.json", `{"scripts":{"prove":"make prove"}}`);
    put("proof/.gitignore", "/out\nmine.txt");
    expect(await main(["init"])).toBe(0);
    expect(readFileSync(join(home, "package.json"), "utf8")).toBe(`{"scripts":{"prove":"make prove"}}`);
    expect(readFileSync(join(home, "proof/.gitignore"), "utf8")).toBe("/out\nmine.txt\n.auth/\ntest-results/\n*.replaced/\n");
    expect(said).toContain("has a prove script of its own");
    expect(said).toContain("npx proof-recipe prove");
  });

  it("needs a package.json it can read", async () => {
    put("package.json", "{ nope");
    expect(await mistake("init")).toContain("can't be read as JSON");
  });

  it.each([`{}`, `{"name":"a"}`, `{\n\t"scripts": {},\n\t"name": "a"\n}`, `{\r\n  "name": "a",\r\n  "scripts": { "a": "b" }\r\n}\r\n`, `{ "x": { "scripts": {} } }`])("adds a script to any package.json: %j", (text) => {
    const after = JSON.parse(withScript(text, "prove", "p")) as { scripts: Record<string, string> };
    expect(after).toEqual({ ...JSON.parse(text), scripts: { ...JSON.parse(text).scripts, prove: "p" } });
  });
});

describe("names of proofs", () => {
  const flow = (more: Partial<ProvenFlow>): ProvenFlow => ({ flow: "pay", title: "a member pays", project: "web", verdict: "proved", ...more }) as ProvenFlow;
  const card = flow({ title: "a member pays › card", scenario: { group: "a member pays", name: "card", title: "With a card" } });
  const phone = flow({ title: "a member pays › card", project: "phone", scenario: { group: "a member pays", name: "card" } });

  it("takes each one it prints", () => {
    for (const each of [card, phone]) {
      for (const name of [nameOf(each), each.title, "a member pays", "pay/card", "PAY", "“a member pays › card”", `${each.title} (${each.project})`]) expect(isNamed(each, name)).toBe(true);
    }
    expect(named([card, phone], "a member pays › card (phone)")).toEqual([phone]);
    expect(named([card, phone, flow({ flow: "pay-later", title: "later" })], "pay")).toEqual([card, phone]);
    expect(named([flow({ flow: "pay-later", title: "later" })], "pay")).toHaveLength(1);
  });
});

describe("settings", () => {
  it("stops at what can't work, in one sentence", () => {
    expect(() => checkSettings({ htmlMoments: "check" })).toThrow('htmlMoments is "fails", "checks", "all" or false, not "check". Did you mean "checks"?');
    expect(() => checkSettings({ videoFrom: "load" })).toThrow(/videoFrom is "loaded" or "opened"/);
    expect(() => checkSettings({ recordingSize: { width: 1280 } })).toThrow(/recordingSize is a width and a height/);
    expect(() => checkSettings({ signedin: {} })).toThrow("There is no setting signedin. Did you mean signedIn?");
    expect(() => checkSettings({ signedIn: { ada: { account: "a" } } })).toThrow(/signedIn\.ada is/);
    expect(() => checkSettings({ viewport: null, baseURL: "x", myOwn: 1, htmlMoments: false, videoFrom: "opened", signedIn: { ada: "a.json" } })).not.toThrow();
    expect(() => checkOptions({ trial: "x", configDir: "/", _mode: "test" }, ["out", "trail"])).toThrow("The reporter has no option trial. Did you mean trail? It has: out, trail.");
  });

  it("notices a name that is almost someone's", () => {
    expect(almost("membr", ["member", "admin"])).toBe("member");
    expect(almost("Member", ["member"])).toBe("member");
    for (const name of ["member", "member2", "member 2", "visitor"]) expect(almost(name, ["member", "admin"])).toBeUndefined();
    expect(misspelt({ PROOF_VIDOE: "1", PROOF_MEMBER_EMAIL: "a", PROOF_VIDEO: "1", PROOF_STAGING_URL: "x" })).toEqual(["PROOF_VIDOE is not a variable of this tool. Did you mean PROOF_VIDEO?"]);
    expect(nearest("xyz", ["prove"])).toBeUndefined();
  });
});
