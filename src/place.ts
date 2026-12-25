import type { ProofEvent, ServerRow, StepTrace, TrailRow } from "./types.js";

/** Every trace id this tool makes begins like this, so another proof's rows can be told apart. */
export const traceMark = "70726f6f";

/** The step reached at a second, counted from 0; -1 before the first. */
export function stepAt(events: ProofEvent[], second: number): number {
  return events.filter((event) => event.kind === "step" && event.at <= second).length - 1;
}

/** How far a time from the `Date` header, which has whole seconds, can be off. */
const coarse = 600;

/**
 * A row known to be of a step, whose shifted time falls just outside it, stands at that step's
 * edge. Further out it is work that took longer than the step, and keeps its time.
 */
function within(ms: number, step: number, events: ProofEvent[], zeroAt: number): number {
  const steps: ProofEvent[] = events.filter((event) => event.kind === "step");
  const from: number | undefined = steps[step] && zeroAt + steps[step].at * 1000;
  const next: number | undefined = steps[step + 1] && zeroAt + steps[step + 1]!.at * 1000 - 1;
  if (from !== undefined && ms < from && from - ms <= coarse) return from;
  if (next !== undefined && ms > next && ms - next <= coarse) return next;
  return ms;
}

/**
 * Puts each server row under the step it belongs to, and says how it was matched:
 * 1. by the trace id the browser stamped on that step's requests,
 * 2. else by a sibling row of the same request that carried a trace,
 * 3. else by time (approximate, and the row may be another proof's).
 * A row that carries another proof's trace is left out. Times are shifted from the server's clock
 * to the runner's, so a row stands at its moment of the video.
 */
export function placed(
  rows: ServerRow[],
  events: ProofEvent[],
  zeroAt: number,
  offset: number,
  traces: StepTrace[] = [],
): TrailRow[] {
  rows.forEach((row, index) => {
    const wrong: string | undefined = typeof row?.name !== "string" || row.name === "" ? "no name" : Number.isNaN(Date.parse(row.at)) ? `no time that can be read in "at" (${JSON.stringify(row.at)})` : undefined;
    if (wrong !== undefined) throw new Error(`row ${index + 1} that readTrail gave has ${wrong}. Each has a name, and at as a date such as "2026-01-31T09:30:00.000Z".`);
  });
  const traced = new Map(traces.map((trace) => [trace.traceId, trace.step]));
  const byRequest = new Map<string, number>();
  const foreign = new Set<string>();
  const isForeign = (row: ServerRow): boolean => Boolean(row.traceId?.startsWith(traceMark) && !traced.has(row.traceId));

  for (const row of rows) {
    if (!row.requestId) continue;
    const step: number | undefined = row.traceId ? traced.get(row.traceId) : undefined;
    if (step !== undefined) byRequest.set(row.requestId, step);
    else if (isForeign(row)) foreign.add(row.requestId);
  }

  return rows.flatMap((row): TrailRow[] => {
    const ms: number = Date.parse(row.at) - offset;
    const standing = (step?: number): ServerRow =>
      Number.isNaN(ms) ? row : { ...row, at: new Date(offset !== 0 && step !== undefined ? within(ms, step, events, zeroAt) : ms).toISOString() };
    const byTrace: number | undefined = row.traceId ? traced.get(row.traceId) : undefined;
    if (byTrace !== undefined) return [{ ...standing(byTrace), step: byTrace, matched: "trace" }];
    const sibling: number | undefined = row.requestId ? byRequest.get(row.requestId) : undefined;
    if (sibling !== undefined) return [{ ...standing(sibling), step: sibling, matched: "request" }];
    if (isForeign(row) || (row.requestId && foreign.has(row.requestId))) return [];
    return [{ ...standing(), step: stepAt(events, Math.max(0, (ms - zeroAt) / 1000)), matched: "time" }];
  });
}

/** Server clock minus runner clock, from the app's Date header. */
export async function clockOffset(baseUrl: string): Promise<number> {
  try {
    const asked: number = Date.now();
    const response: Response = await fetch(baseUrl, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(5_000) });
    const served: string | null = response.headers.get("date");
    if (served === null) return 0;
    // The header has whole seconds only, so it is half a second behind on average. A difference
    // smaller than that is no difference.
    const offset: number = Date.parse(served) + 500 - (asked + Date.now()) / 2;
    return Math.abs(offset) <= 1_000 ? 0 : offset;
  } catch {
    return 0;
  }
}
