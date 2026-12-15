/**
 * Server side of the lane, as a sketch for any Node HTTP framework (Express-style here).
 * Two pieces:
 *   1. Record what each request did, with the trace id from its W3C `traceparent` header.
 *   2. A staff-only read that answers those rows for a list of trace ids within a window.
 * If you already run OpenTelemetry (or Sentry, Datadog, Honeycomb…), skip both: they read the
 * same traceparent header, so your trail source can query spans by trace id from that backend.
 */
import type { NextFunction, Request, Response } from "express";

export interface AuditRow {
  at: string;
  traceId?: string;
  requestId: string;
  name: string;
  outcome: string;
  actor?: string;
  effect?: "read" | "write" | "destructive" | "system";
  milliseconds?: number;
}

/** Your storage: a table, a log index… Must allow reading by trace id and time. */
export interface AuditLog {
  write(row: AuditRow): Promise<void>;
  byTraces(traceIds: string[], from: Date, until: Date): Promise<AuditRow[]>;
}

export function traceIdOf(traceparent: string | undefined): string | undefined {
  return /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(traceparent ?? "")?.[1];
}

/** 1. Wrap each meaningful action (a use case, a mutation) — not every static asset. */
export async function audited<T>(
  log: AuditLog,
  request: Request,
  name: string,
  effect: AuditRow["effect"],
  work: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  const base = {
    at: new Date().toISOString(),
    traceId: traceIdOf(request.header("traceparent")),
    requestId: String(request.header("x-request-id") ?? crypto.randomUUID()),
    name,
    effect,
    actor: (request as Request & { user?: { id: string } }).user?.id,
  };
  try {
    const result = await work();
    await log.write({ ...base, outcome: "done", milliseconds: Date.now() - started });
    return result;
  } catch (error) {
    await log.write({ ...base, outcome: "failed", milliseconds: Date.now() - started });
    throw error;
  }
}

const hour = 60 * 60 * 1000;

/** 2. GET /internal/proof-trail?traceId=…&traceId=…&from=…&until=… (staff only). */
export function proofTrail(log: AuditLog, isStaff: (request: Request) => boolean) {
  return async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      if (!isStaff(request)) {
        response.status(403).end();
        return;
      }
      const traceIds = ([] as string[]).concat((request.query.traceId as string[] | string) ?? []);
      const from = new Date(String(request.query.from));
      const until = new Date(String(request.query.until));
      if (!(until.getTime() - from.getTime() <= hour) || traceIds.length === 0) {
        response.status(400).json({ error: "Ask for trace ids within at most an hour." });
        return;
      }
      response.json({ rows: await log.byTraces(traceIds, from, until) });
    } catch (error) {
      next(error);
    }
  };
}
