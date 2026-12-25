import { compileFunction } from "node:vm";
/** Where `below` was called, before any source map is applied: whoever reads it applies them. */
export function callerOf(below) {
    const { prepareStackTrace, stackTraceLimit } = Error;
    try {
        Error.stackTraceLimit = 1;
        Error.prepareStackTrace = (_, [frame]) => frame && { file: frame.getFileName(), line: frame.getLineNumber(), column: frame.getColumnNumber() };
        const seen = {};
        Error.captureStackTrace(seen, below);
        const place = seen.stack;
        return place?.file && place.line ? { file: place.file, line: place.line, column: place.column ?? 1 } : undefined;
    }
    finally {
        Object.assign(Error, { prepareStackTrace, stackTraceLimit });
    }
}
/** The same function, called from `place` as far as a stack trace can tell. */
export function calledAt(place, call) {
    if (!place)
        return call;
    const before = "return ";
    const from = compileFunction(`${before}call(...args)`, ["call", "args"], { filename: place.file, lineOffset: place.line - 1, columnOffset: place.column - 1 - before.length });
    return (...args) => from(call, args);
}
