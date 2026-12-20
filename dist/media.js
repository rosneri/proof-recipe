import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
/** Reads each recording into base64 and removes the file, so index.html alone carries the run. */
export function inlined(folder, flows) {
    const files = flows.flatMap((flow) => [
        ...(flow.video === undefined ? [] : [flow.video]),
        ...flow.extraVideos,
    ]);
    return files.map((file) => {
        const path = join(folder, file);
        const base64 = readFileSync(path).toString("base64");
        rmSync(path);
        return { file, base64 };
    });
}
