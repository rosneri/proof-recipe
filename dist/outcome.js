import { existsSync, readFileSync, writeFileSync } from "node:fs";
/** The variable that names the file. */
export const outcomeFile = "PROOF_OUTCOME";
export function outcomeAt(path) {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}
export function tell(outcome) {
    const path = process.env[outcomeFile];
    if (path)
        writeFileSync(path, JSON.stringify({ ...outcomeAt(path), ...outcome }));
}
