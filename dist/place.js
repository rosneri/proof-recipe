function stepAt(events, second) {
    const reached = events.filter((e) => e.kind === "step" && e.at <= second).length;
    return Math.max(0, reached - 1);
}
/**
 * Puts each server row under the step it belongs to:
 * 1. by the trace id the browser stamped on that step's requests,
 * 2. else by a sibling row of the same request that carried a trace,
 * 3. else by time, after shifting by the server clock's offset (approximate).
 */
export function placed(rows, events, zeroAt, offset, traces = []) {
    const traced = new Map(traces.map((trace) => [trace.traceId, trace.step]));
    const byRequest = new Map();
    for (const row of rows) {
        const step = row.traceId ? traced.get(row.traceId) : undefined;
        if (step !== undefined && row.requestId)
            byRequest.set(row.requestId, step);
    }
    function stepOf(row) {
        const step = (row.traceId ? traced.get(row.traceId) : undefined) ??
            (row.requestId ? byRequest.get(row.requestId) : undefined);
        return step ?? stepAt(events, (Date.parse(row.at) - offset - zeroAt) / 1000);
    }
    return rows.map((row) => ({ ...row, step: stepOf(row) }));
}
/** Server clock minus runner clock, from the app's Date header (1 s resolution). */
export async function clockOffset(baseUrl) {
    try {
        const response = await fetch(baseUrl, { method: "HEAD", redirect: "manual" });
        const served = response.headers.get("date");
        return served === null ? 0 : Date.parse(served) - Date.now();
    }
    catch {
        return 0;
    }
}
