import { basename } from "node:path";
function two(value) {
    return String(value).padStart(2, "0");
}
export function runFolderName(startedAt, against) {
    const day = `${startedAt.getFullYear()}${two(startedAt.getMonth() + 1)}${two(startedAt.getDate())}`;
    return `${day}-${two(startedAt.getHours())}${two(startedAt.getMinutes())}-${against}`;
}
export function flowName(specFile) {
    return basename(specFile).replace(/\.proof\.ts$/, "");
}
function failedAt(events) {
    return events.find((event) => event.kind === "fail")?.at ?? events.at(-1)?.at;
}
export function provenFlow(ending) {
    const flow = {
        flow: ending.flow,
        title: ending.title,
        project: ending.project,
        verdict: ending.passed ? "proved" : "failed",
        ...(ending.video !== undefined && { video: ending.video }),
        extraVideos: ending.extraVideos,
        events: ending.record.events,
        trail: [...(ending.record.lane ?? [])],
        trailRead: false,
        actors: ending.record.actors,
        shown: ending.record.shown,
        visits: ending.record.visits ?? [],
        ...(ending.record.scenario && { scenario: ending.record.scenario }),
    };
    if (ending.passed)
        return flow;
    const at = failedAt(ending.record.events);
    return {
        ...flow,
        ...(at !== undefined && { failedAt: at }),
        error: ending.error ?? "the test failed without a message",
    };
}
