import type { ProofEvent, ServerRow, StepTrace, TrailRow } from "./types.js";

function stepAt(events: ProofEvent[], second: number): number {
  const reached: number = events.filter((e) => e.kind === "step" && e.at <= second).length;
  return Math.max(0, reached - 1);
}

/**
 * Puts each server row under the step it belongs to:
 * 1. by the trace id the browser stamped on that step's requests,
 * 2. else by a sibling row of the same request that carried a trace,
 * 3. else by time, after shifting by the server clock's offset (approximate).
 */
export function placed(
  rows: ServerRow[],
  events: ProofEvent[],
  zeroAt: number,
  offset: number,
  traces: StepTrace[] = [],
): TrailRow[] {
  const traced = new Map(traces.map((trace) => [trace.traceId, trace.step]));
  const byRequest = new Map<string, number>();

  for (const row of rows) {
    const step: number | undefined = row.traceId ? traced.get(row.traceId) : undefined;
    if (step !== undefined && row.requestId) byRequest.set(row.requestId, step);
  }

  function stepOf(row: ServerRow): number {
    const step: number | undefined =
      (row.traceId ? traced.get(row.traceId) : undefined) ??
      (row.requestId ? byRequest.get(row.requestId) : undefined);
    return step ?? stepAt(events, (Date.parse(row.at) - offset - zeroAt) / 1000);
  }

  return rows.map((row) => ({ ...row, step: stepOf(row) }));
}

/** Server clock minus runner clock, from the app's Date header (1 s resolution). */
export async function clockOffset(baseUrl: string): Promise<number> {
  try {
    const response: Response = await fetch(baseUrl, { method: "HEAD", redirect: "manual" });
    const served: string | null = response.headers.get("date");
    return served === null ? 0 : Date.parse(served) - Date.now();
  } catch {
    return 0;
  }
}
