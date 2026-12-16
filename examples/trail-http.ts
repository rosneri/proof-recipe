import type { ReadTrail, ServerRow } from "../src/types";

/**
 * A trail source that asks your app for what it did during a flow.
 * Use it with: PROOF_TRAIL=examples/trail-http.ts PROOF_TRAIL_TOKEN=… npm run prove -- <flow>
 *
 * The endpoint is yours to build (see examples/server-trail.ts). Keep it staff-only,
 * window-limited and read-only. The token comes from the environment, never the repo.
 */
export const readTrail: ReadTrail = async (ask) => {
  const token: string | undefined = process.env.PROOF_TRAIL_TOKEN;
  if (!token) throw new Error("PROOF_TRAIL_TOKEN is not set");

  const query = new URLSearchParams({ from: ask.from, until: ask.until });
  for (const id of ask.traceIds) query.append("traceId", id);

  const response: Response = await fetch(`${ask.baseUrl}/internal/proof-trail?${query}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`proof-trail answered ${response.status}`);

  const body = (await response.json()) as { rows: ServerRow[] };
  return body.rows;
};
