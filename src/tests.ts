import type { Suite, TestCase } from "@playwright/test/reporter";
import { readFileSync } from "node:fs";
import { recordName } from "./parts.js";

/** Which tests of a run are proofs, and why one of them has nothing to show. */

/** The spec file a test is written in (a test made by `variations()` is located in this package). */
export function specFileOf(test: TestCase): string {
  let suite: Suite | undefined = test.parent;
  while (suite && suite.type !== "file") suite = suite.parent;
  return suite?.location?.file ?? test.location.file;
}

const sources = new Map<string, string[]>();

function linesOf(file: string): string[] {
  let lines: string[] | undefined = sources.get(file);
  if (!lines) {
    try {
      lines = readFileSync(file, "utf8").split("\n");
    } catch {
      lines = [];
    }
    sources.set(file, lines);
  }
  return lines;
}

/**
 * A test is a proof when it left a record, or, for one that never got that far, when it is written
 * with `proof`. `all` tells where the next test in the file begins, and `recorded` which ones left a
 * record in the run folder.
 */
export function isProof(test: TestCase, all: TestCase[], recorded: ReadonlySet<TestCase> = new Set()): boolean {
  if (recorded.has(test)) return true;
  if (test.results.some((result) => result.attachments.some((each) => each.name === recordName))) return true;
  const file: string = specFileOf(test);
  // Made by `variations()`.
  if (test.location.file !== file) return true;
  const next: number = Math.min(
    ...all.filter((other) => other.location.file === file && other.location.line > test.location.line).map((other) => other.location.line),
    Number.POSITIVE_INFINITY,
  );
  return /\bproof\b/.test(
    linesOf(file)
      .slice(test.location.line - 1, next - 1)
      .join("\n"),
  );
}

export interface Around {
  all: TestCase[];
  /** Playwright's word for how the whole run ended. */
  ended: string;
  maxFailures: number;
}

/** What the test says about being skipped, or what kept it from starting. */
export function reasonOf(test: TestCase, { all, ended, maxFailures }: Around): string | undefined {
  const marks = [...test.annotations, ...test.results.flatMap((result) => result.annotations ?? [])];
  const skipped = marks.find((each) => each.type === "skip" || each.type === "fixme");
  if (skipped) return skipped.description ? sentence(skipped.description) : skipped.type === "fixme" ? "Marked as not working yet (fixme)." : undefined;

  const failed: TestCase[] = all.filter((each) => each.results.length > 0 && each.outcome() === "unexpected");
  const needs: string[] = test.parent.project()?.dependencies ?? [];
  const setup: TestCase | undefined = failed.find((each) => needs.includes(each.parent.project()?.name ?? ""));
  if (setup) return `The setup before it failed: ${setup.title}.`;
  if (ended === "interrupted") return "The run was stopped before it started.";
  if (ended === "timedout") return "The run ran out of time before it started.";
  if (maxFailures > 0 && failed.length >= maxFailures) return `The run stops after ${maxFailures === 1 ? "the first failure" : `${maxFailures} failures`}.`;
  const before: TestCase | undefined = failed.find((each) => each.parent === test.parent);
  if (before) return `A test before it in the same group failed: ${before.title}.`;
  return undefined;
}

function sentence(text: string): string {
  const trimmed: string = text.trim();
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
