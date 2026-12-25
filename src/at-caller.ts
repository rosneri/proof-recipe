import { compileFunction } from "node:vm";

/** Playwright writes a test down where `test()` is called, so one made in here would stand in this package. */

interface Place {
  file: string;
  line: number;
  column: number;
}

/** Where `below` was called, before any source map is applied: whoever reads it applies them. */
export function callerOf(below: (...args: never[]) => unknown): Place | undefined {
  const { prepareStackTrace, stackTraceLimit } = Error;
  try {
    Error.stackTraceLimit = 1;
    Error.prepareStackTrace = (_, [frame]) => frame && { file: frame.getFileName(), line: frame.getLineNumber(), column: frame.getColumnNumber() };
    const seen: { stack?: unknown } = {};
    Error.captureStackTrace(seen, below);
    const place = seen.stack as Partial<Place> | undefined;
    return place?.file && place.line ? { file: place.file, line: place.line, column: place.column ?? 1 } : undefined;
  } finally {
    Object.assign(Error, { prepareStackTrace, stackTraceLimit });
  }
}

/** The same function, called from `place` as far as a stack trace can tell. */
export function calledAt<Args extends unknown[], Result>(place: Place | undefined, call: (...args: Args) => Result): (...args: Args) => Result {
  if (!place) return call;
  const before = "return ";
  const from = compileFunction(`${before}call(...args)`, ["call", "args"], { filename: place.file, lineOffset: place.line - 1, columnOffset: place.column - 1 - before.length }) as (call: (...args: Args) => Result, args: Args) => Result;
  return (...args) => from(call, args);
}
