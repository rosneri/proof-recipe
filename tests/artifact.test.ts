import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { artifactOf } from "../src/artifact";
import { playerOf, readPlayer } from "../src/player";
import { runFormat, type ProofRun, type ProvenFlow } from "../src/types";

function flow(name: string): ProvenFlow {
  return { id: `web › ${name}.proof.ts › ${name}`, title: name, flow: name, project: "web", verdict: "passed", extraVideos: [], video: `${name}.webm`, events: [{ at: 0.2, kind: "check", text: "it works", shot: `shots/${name}.png` }], trail: [] } as unknown as ProvenFlow;
}

const run: ProofRun = { format: runFormat, startedAt: "2026-01-03T09:05:00.000Z", commit: "abc", against: "local", flows: [flow("pay"), flow("refund")] } as unknown as ProofRun;

/** A player whose recordings and pictures are beside it. */
function besideIt(): string {
  const folder: string = mkdtempSync(join(tmpdir(), "artifact-"));
  mkdirSync(join(folder, "shots"));
  for (const name of ["pay", "refund"]) {
    writeFileSync(join(folder, `${name}.webm`), `film of ${name}`);
    writeFileSync(join(folder, "shots", `${name}.png`), `picture of ${name}`);
  }
  writeFileSync(join(folder, "index.html"), playerOf(run));
  return folder;
}

describe("artifactOf", () => {
  it("puts what was beside the player inside the page", () => {
    const made = readPlayer(artifactOf(besideIt()).html);
    expect(made.media.map(({ file, base64 }) => [file, Buffer.from(base64, "base64").toString()])).toEqual([["pay.webm", "film of pay"], ["refund.webm", "film of refund"]]);
    expect(made.pictures.map(({ file }) => file)).toEqual(["shots/pay.png", "shots/refund.png"]);
  });

  it("takes one proof, with nothing of the others", () => {
    const { html } = artifactOf(besideIt(), { only: "refund" });
    expect(readPlayer(html).run.flows.map((each) => each.title)).toEqual(["refund"]);
    expect(html).not.toContain(Buffer.from("film of pay").toString("base64"));
  });

  it("refuses a page that is too large, and names the proofs", () => {
    expect(() => artifactOf(besideIt(), { most: 1000 })).toThrow(/--flow.*"pay", "refund"/);
  });

  it("refuses a player whose recording is nowhere", () => {
    const folder: string = mkdtempSync(join(tmpdir(), "artifact-"));
    writeFileSync(join(folder, "index.html"), playerOf(run));
    expect(() => artifactOf(folder)).toThrow(/pay\.webm is neither in the player nor beside it/);
  });

  it("reads nothing beside a player that came alone", () => {
    const folder: string = besideIt();
    writeFileSync(join(folder, "From Dana.html"), playerOf(run));
    expect(() => artifactOf(join(folder, "From Dana.html"))).toThrow(/neither in the player/);
  });
});
