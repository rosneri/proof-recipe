export const shotsFolder = "shots";
export const snapsFolder = "snaps";
/** The attachment name of the n-th event's screenshot, counted from 0. */
export function shotName(index) {
    return `proof-shot-${String(index + 1).padStart(3, "0")}.png`;
}
/** The attachment name of the n-th event's HTML capture, counted from 0. */
export function htmlName(index) {
    return `proof-html-${String(index + 1).padStart(3, "0")}.html`;
}
/**
 * Points each event at its screenshot and HTML capture in the run folder, and lists the files
 * to copy there. An event whose file was not attached loses the reference.
 */
export function placedShots(events, attached, prefix) {
    const copies = [];
    function place(name, folder, lead) {
        const from = name === undefined ? undefined : attached.get(name);
        if (name === undefined || from === undefined)
            return undefined;
        const to = `${folder}/${prefix}-${name.replace(lead, "")}`;
        copies.push({ from, to });
        return to;
    }
    const placed = events.map(({ shot, html, ...rest }) => {
        const shotTo = place(shot, shotsFolder, /^proof-shot-/);
        const htmlTo = place(html, snapsFolder, /^proof-html-/);
        return { ...rest, ...(shotTo !== undefined && { shot: shotTo }), ...(htmlTo !== undefined && { html: htmlTo }) };
    });
    return { events: placed, copies };
}
