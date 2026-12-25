import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root: string = fileURLToPath(new URL("..", import.meta.url));
const flows: string = `${root}flows`;

/** Named deployments you can prove against. Add yours (never put secrets here). */
const deployments: Record<string, string> = {
  local: process.env.PROOF_BASE_URL ?? `http://localhost:${process.env.PORT ?? "3000"}`,
  staging: process.env.PROOF_STAGING_URL ?? "",
};

function file(flow: string): string {
  return `${flow.replace(/\.proof\.ts$/, "")}.proof.ts`;
}

/** The folders under flows/ that hold flows. */
function projects(): string[] {
  return readdirSync(flows, { withFileTypes: true }).filter((each) => each.isDirectory()).map((each) => each.name);
}

/** Exactly this file, as Playwright takes it: a pattern. */
function patternOf(flow: string): string {
  return `[\\\\/]${file(flow).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
}

function folderOf(flow: string): string | undefined {
  return projects().find((folder) => existsSync(`${flows}/${folder}/${file(flow)}`));
}

/** Whether a flow of this project has a namesake in another, so its name alone may mean that one. */
function hasNamesake(project: string): boolean {
  const folder: string = existsSync(`${flows}/${project}`) ? project : "web";
  const others: string[] = projects().filter((each) => each !== folder);
  const own = existsSync(`${flows}/${folder}`) ? readdirSync(`${flows}/${folder}`, { recursive: true, encoding: "utf8" }) : [];
  return own.some((name) => name.endsWith(".proof.ts") && others.some((each) => existsSync(`${flows}/${each}/${name}`)));
}

/** How many letters differ, so a mistyped name still finds its flow. */
function apart(a: string, b: string): number {
  let row: number[] = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i += 1) {
    const next: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/** What to say when a flow does not exist: the closest one, and all of them. */
function unknown(asked: string): string {
  const all: string[] = projects().flatMap((folder) =>
    readdirSync(`${flows}/${folder}`).filter((name) => name.endsWith(".proof.ts")).map((name) => name.replace(/\.proof\.ts$/, "")),
  );
  const name: string = asked.replace(/\.proof\.ts$/, "").toLowerCase();
  const near = all
    .map((each) => ({ each, far: each.includes(name) || name.includes(each) ? 0 : apart(name, each) / Math.max(name.length, each.length) }))
    .sort((a, b) => a.far - b.far)[0];
  return `No flow is called "${asked}".${near && near.far < 0.5 ? ` Did you mean ${near.each}?` : ""}\nThere are: ${all.join(", ")}\n`;
}

/** A port nothing listens on: this one when it is free. */
function freePort(wanted: number): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", (error) => (wanted === 0 ? fail(error) : freePort(0).then(done, fail)));
    server.listen(wanted, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });
}

async function answers(url: string): Promise<boolean> {
  try {
    const plain = new URL(url);
    const { username, password } = plain;
    plain.username = plain.password = "";
    // A name and password in the address are sent the way a browser does.
    const headers: Record<string, string> = username === "" ? {} : { authorization: `Basic ${Buffer.from(`${decodeURIComponent(username)}:${decodeURIComponent(password)}`).toString("base64")}` };
    return (await fetch(plain, { redirect: "manual", headers })).status < 500;
  } catch {
    return false;
  }
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: "string" },
      against: { type: "string", default: "local" },
      "base-url": { type: "string" },
      grep: { type: "string" },
      into: { type: "string" },
      commit: { type: "string" },
      app: { type: "string" },
      harmless: { type: "string", multiple: true },
    },
  });

  const missing: string[] = positionals.filter((flow) => folderOf(flow) === undefined);
  if (missing.length > 0) {
    process.stderr.write(missing.map(unknown).join(""));
    return 2;
  }
  const folders = new Set(positionals.map(folderOf));
  const [only] = [...folders];
  const project: string = values.project ?? (folders.size === 1 && only ? only : "web");
  const against: string = values.against ?? "local";
  // The self-test's app starts with each flow, at the address the run is given.
  const baseUrl: string | undefined = values["base-url"] ?? (project === "selftest" ? `http://127.0.0.1:${await freePort(4178)}` : deployments[against]);

  if (!baseUrl) {
    process.stderr.write(`No address for "${against}": pass --base-url or add it to deployments.\n`);
    return 2;
  }
  const into: string | undefined = values.into === undefined ? undefined : resolve(values.into);
  if (into !== undefined && !existsSync(into)) {
    process.stderr.write(`No player to update at ${into}.\n`);
    return 2;
  }
  if (project !== "selftest" && !(await answers(baseUrl))) {
    process.stderr.write(`${baseUrl} does not answer. Start the app, then run again.\n`);
    return 2;
  }

  const run = spawnSync(
    "npx",
    ["playwright", "test", "--config", "proof.config.ts", `--project=${project}`, ...positionals.map(patternOf), ...(values.grep ? ["--grep", values.grep] : [])],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        // An address of your own says where it ran better than the word that goes with the default one.
        PROOF_AGAINST: values["base-url"] !== undefined && values.against === "local" ? new URL(values["base-url"]).host : against,
        PROOF_BASE_URL: baseUrl,
        PROOF_COMMAND: [
          "npm run prove --",
          ...(values.project === undefined && !hasNamesake(project) ? [] : ["--project", project]),
          ...(against === "local" ? [] : ["--against", against]),
          ...(values["base-url"] === undefined ? [] : ["--base-url", values["base-url"]]),
        ].join("\n"),
        ...(into !== undefined && { PROOF_INTO: into }),
        ...(values.harmless && { PROOF_HARMLESS: values.harmless.join("\n") }),
        ...(values.commit !== undefined && { PROOF_COMMIT: values.commit }),
        ...(values.app !== undefined && { PROOF_APP: resolve(values.app) }),
        PROOF_RUN: process.env.PROOF_RUN ?? String(process.pid),
        ...(project === "selftest" && {
          PROOF_TRAIL: process.env.PROOF_TRAIL ?? `${root}flows/selftest/harbor-trail.ts`,
          HARBOR_LOG: join(mkdtempSync(join(tmpdir(), "harbor-")), "log.jsonl"),
        }),
      },
    },
  );
  return run.status ?? 1;
}

process.exitCode = await main();
