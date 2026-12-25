import { beforeOf } from "./changes.js";
function many(count, one, more = `${one}s`) {
    return `${count} ${count === 1 ? one : more}`;
}
export function megabytes(bytes) {
    if (bytes < 100_000)
        return `${Math.max(1, Math.round(bytes / 1000))} kB`;
    return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}
function all(flows, of) {
    return [...new Set(flows.flatMap((flow) => of(flow) ?? []))];
}
/** A few names, and how many more there are. */
function names(list, most = 8) {
    return list.length <= most ? list.join(", ") : `${list.slice(0, most).join(", ")} and ${list.length - most} more`;
}
function places(flow, found) {
    return `${found.name} is in “${flow.title}”${flow.before ? " as it was before" : ""}: ${names(found.where, 3)}`;
}
/** What was found, once for each thing, however many proofs hold it. */
function told(flows, of) {
    const seen = new Map();
    for (const flow of flows) {
        for (const found of of(flow) ?? []) {
            if (found.harmless)
                continue;
            const known = seen.get(found.name);
            if (known)
                known.more += 1;
            else
                seen.set(found.name, { flow, found, more: 0 });
        }
    }
    return [...seen.values()].map(({ flow, found, more }) => `${places(flow, found)}${more > 0 ? `, and in ${many(more, "other proof")}` : ""}.`);
}
/** The masks that hid something, each with where when that isn't in every proof. */
function masked(flows, hid) {
    const recorded = flows.filter((flow) => !flow.triedAgain && flow.events.length > 0);
    const told = hid.map((name) => {
        const count = recorded.filter((flow) => flow.carries?.matched?.includes(name)).length;
        return count === recorded.length || count === 0 ? name : `${name} (only on the pages of ${many(count, "proof")})`;
    });
    return `Masked: ${names(told)}.`;
}
/** Masks of the proofs that have a recording from before. It may be of another selector under the same name, so none is taken to have covered that. */
function notCovering(flows) {
    return [...new Set(flows.flatMap((flow) => (flow.triedAgain || beforeOf(flows, flow) === undefined ? [] : (flow.carries?.masks ?? []))))];
}
/** Recordings nobody searched for the secrets of their own run, as when it was cut off. */
export function unsearched(flows) {
    return flows.filter((flow) => !flow.old && (!flow.triedAgain || flow.before) && flow.events.length > 0 && flow.searched !== "known");
}
/** Whether a known secret is in the player that nobody has called harmless. */
export function isUnsafe(run) {
    return run.flows.some((flow) => (flow.found ?? []).some((each) => !each.harmless));
}
export function contentsOf(run) {
    const { flows } = run;
    const harmless = new Set(all(flows, (flow) => [...(flow.found ?? []), ...(flow.lookLike ?? [])].flatMap((each) => (each.harmless ? [each.name] : []))));
    const recorded = flows.filter((flow) => flow.events.length > 0);
    const silent = recorded.filter((flow) => flow.carries === undefined);
    const keptIn = all(flows, (flow) => flow.carries?.keptSignIns);
    const recordings = new Set(flows.flatMap((flow) => (flow.clips ? flow.clips.flatMap((clip) => clip.file ?? []) : [flow.video, ...flow.extraVideos].filter((each) => each !== undefined)))).size;
    const saved = flows.flatMap((flow) => flow.events.filter((event) => event.html !== undefined)).length;
    const pictures = flows.flatMap((flow) => flow.events.flatMap((event) => [event.shot, ...(event.also ?? []).map((each) => each.shot)].filter((each) => each !== undefined))).length;
    const signedIn = all(flows, (flow) => flow.carries?.signedIn);
    const sessions = all(flows, (flow) => flow.carries?.sessions).filter((name) => !signedIn.includes(name));
    const masks = all(flows, (flow) => flow.carries?.masks);
    const matched = new Set(all(flows, (flow) => flow.carries?.matched));
    const unused = masks.filter((name) => !matched.has(name));
    const notHidden = all(flows, (flow) => flow.carries?.notHidden);
    const notSearched = all(flows, (flow) => flow.carries?.notSearched);
    const safe = all(flows, (flow) => flow.carries?.safeParams);
    const dark = flows.filter((flow) => (flow.clips?.length ?? 0) > 0 && flow.clips.every((clip) => clip.file === undefined));
    const bare = notCovering(flows);
    const bad = told(flows, (flow) => flow.found);
    const unknown = flows.filter((flow) => (!flow.triedAgain || flow.before) && flow.events.length > 0 && flow.searched !== "known").length;
    const looked = run.unfinished && flows.every((flow) => flow.searched === undefined)
        ? "Not searched for secrets, because the run had not finished."
        : run.unfinished && unknown > 0
            ? "Not searched for the run's own secrets, because it had not finished. The text was only searched for what is shaped like a token."
            : unknown === 0
                ? `No ${harmless.size > 0 ? "other " : ""}known secrets found in the text${recordings === 0 && pictures === 0 ? "" : ", or on the pages at each step and check. What the recordings show in between is not searched"}.${flows.some((flow) => flow.before) ? " The recordings from before were searched by their own run, for what it knew." : ""}`
                : `Pictures and recordings are not searched. ${unknown === flows.length ? "The" : `For ${many(unknown, "proof")}, the`} run's own secrets were not known here, so the text was only searched for what is shaped like a token.`;
    return {
        size: [
            ...(run.bytes === undefined ? [] : [megabytes(run.bytes)]),
            many(flows.filter((flow) => !flow.triedAgain).length, "proof"),
            many(recordings, "recording"),
            many(saved, "saved page"),
            many(pictures, "picture"),
        ].join(", "),
        bad,
        warnings: [
            ...(bare.length > 0 ? [`The recordings from before are as they were made. What is masked now may show there: ${names(bare)}. Look at Before before you send this.`] : []),
            ...(dark.length > 0 ? [`No recording of ${dark.length === 1 ? `“${dark[0].title}”` : many(dark.length, "proof")}: ${dark[0].clips[0].missing ?? "it was not filmed."}`] : []),
            ...(sessions.length > 0 && signedIn.length === 0 && masks.length === 0 ? ["Someone may have been signed in, and no masks are set. Look at what the pages show before you send it."] : []),
            ...(signedIn.length > 0 && masks.length === 0 ? ["Signed in, and no masks set. Look at what the pages show before you send it."] : []),
            ...(unused.length > 0 ? [`${unused.length === 1 ? "A mask" : "Masks"} that matched nothing: ${names(unused)}.`] : []),
            ...(notHidden.length > 0 ? [`Covered where it is typed or masked, but too short or too common to take out of every text: ${names(notHidden)}. Look for it before you send this.`] : []),
            ...told(flows, (flow) => flow.lookLike).map((each) => `Something shaped like a token: ${each}`),
        ],
        facts: [
            signedIn.length > 0 ? `Signed in: ${names(signedIn)}.` : sessions.length > 0 ? `The browser held a session, which may be a sign-in: ${names(sessions)}.` : silent.length === 0 ? "Nobody was signed in." : "Who was signed in is not known.",
            ...(signedIn.length > 0 && silent.length > 0 ? [`For ${many(silent.length, "proof")} made before 1.0.0 it is not known who was signed in.`] : []),
            ...(keptIn.length > 0 ? [`A kept sign-in was used, so its password was not known, and not searched for: ${names(keptIn)}.`] : []),
            ...(masks.length > unused.length ? [masked(flows, masks.filter((name) => matched.has(name)))] : []),
            ...(safe.length > 0 ? [`Address parameters shown with their values: ${names(safe)}.`] : []),
            ...(bad.length > 0 ? [] : [looked]),
            ...(notSearched.length > 0 ? [`Not searched for, because they don't look like a sign-in: ${names(notSearched)}.`] : []),
            ...(harmless.size > 0 ? [`Called harmless by whoever ran it: ${names([...harmless])}.`] : []),
        ],
    };
}
/** The same for the terminal. */
export function contentsText(run) {
    const { size, bad, warnings, facts } = contentsOf(run);
    const { flows } = run;
    return [
        `What the file carries: ${size}.`,
        ...facts.map((each) => `  ${each}`),
        ...warnings.map((each) => `  ! ${each}`),
        ...(bad.length > 0 ? ["✕ Not safe to send:", ...bad.map((each) => `  ✕ ${each}`), flows.every((flow) => flow.before || !(flow.found ?? []).some((each) => !each.harmless)) ? "  It is in what stands there as before. Compare with a recording that was made with the mask, or leave the comparison out." : "  Mask it, or if it is harmless say so by its name: --harmless '<name>'."] : []),
    ].join("\n");
}
