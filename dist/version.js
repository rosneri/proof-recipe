import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { relative, sep } from "node:path";
export const notKnown = "not known";
/** A git hook, for one, says which repo git is in. The app's is asked for by its folder. */
const { GIT_DIR: _, GIT_WORK_TREE: __, GIT_INDEX_FILE: ___, GIT_PREFIX: ____, ...elsewhere } = process.env;
function run(command, args) {
    try {
        return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5_000, env: elsewhere }).trim();
    }
    catch {
        return undefined;
    }
}
/** Seconds since 1970 when a program started. */
function startOf(pid) {
    const [, days = "0", hours = "0", minutes, seconds] = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(run("ps", ["-o", "etime=", "-p", pid]) ?? "") ?? [];
    if (minutes === undefined)
        return undefined;
    return Date.now() / 1000 - (Number(days) * 86_400 + Number(hours) * 3_600 + Number(minutes) * 60 + Number(seconds));
}
/** All of a repo but the proofs in it, as git takes it. */
function without(proofs, folder) {
    const top = proofs === undefined ? undefined : topOf(folder);
    const inside = top === undefined ? "" : relative(realpathSync(top), realpathSync(proofs));
    return inside === "" || inside.startsWith("..") ? [] : ["--", ":/", `:(exclude,top)${inside.split(sep).join("/")}`];
}
/** The root of the repo a folder is in. */
export function topOf(folder) {
    return run("git", ["-C", folder, "rev-parse", "--show-toplevel"]);
}
/** Whether the app's own files came to another commit after the program in the folder had started. */
function movedSince(folder, pid, only) {
    const moved = Number(/@\{(\d+)/.exec(run("git", ["-C", folder, "reflog", "-1", "--date=unix", "--format=%gd", "HEAD"]) ?? "")?.[1]);
    const started = startOf(pid);
    if (started === undefined || !(moved > started + 1))
        return false;
    const then = run("git", ["-C", folder, "rev-parse", `HEAD@{${new Date(started * 1000).toISOString()}}`]);
    return then === undefined || run("git", ["-C", folder, "diff", "--name-only", then, "HEAD", ...only]) !== "";
}
function commitIn(folder, only) {
    const commit = run("git", ["-C", folder, "rev-parse", "--short", "HEAD"]);
    if (!commit)
        return undefined;
    return { commit, changed: Boolean(run("git", ["-C", folder, "status", "--porcelain", ...only])) };
}
/** The port, when the address is this machine. */
export function localPort(baseUrl) {
    let url;
    try {
        url = new URL(baseUrl);
    }
    catch {
        return undefined;
    }
    if (!/^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/.test(url.hostname))
        return undefined;
    return Number(url.port || (url.protocol === "https:" ? 443 : 80));
}
/** The program that listens on `port`, on Linux. */
function onLinux(port) {
    const inodes = new Set();
    for (const table of ["/proc/net/tcp", "/proc/net/tcp6"]) {
        let lines = [];
        try {
            lines = readFileSync(table, "utf8").split("\n").slice(1);
        }
        catch {
            continue;
        }
        for (const line of lines) {
            const [, local, , state, , , , , , inode] = line.trim().split(/\s+/);
            if (state === "0A" && inode && parseInt(local?.split(":").at(-1) ?? "", 16) === port)
                inodes.add(`socket:[${inode}]`);
        }
    }
    if (inodes.size === 0)
        return undefined;
    for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
        try {
            const open = readdirSync(`/proc/${pid}/fd`);
            for (const each of open) {
                let link = "";
                try {
                    link = readlinkSync(`/proc/${pid}/fd/${each}`);
                }
                catch {
                    // Closed since it was listed.
                }
                if (inodes.has(link))
                    return { pid, folder: readlinkSync(`/proc/${pid}/cwd`) };
            }
        }
        catch {
            // Someone else's program.
        }
    }
    return undefined;
}
function onMac(port) {
    const pid = /^p(\d+)$/m.exec(run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fp"]) ?? "")?.[1];
    const folder = pid && /^n(.+)$/m.exec(run("lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"]) ?? "")?.[1];
    return pid && folder ? { pid, folder } : undefined;
}
export function versionOf({ baseUrl, commit, appFolder, proofs }) {
    if (commit)
        return { commit, commitNote: "as given when it was recorded" };
    const changedToo = (changed) => (changed ? ", which had changes not committed yet" : "");
    if (appFolder) {
        const found = commitIn(appFolder, without(proofs, appFolder));
        return found ? { commit: found.commit, commitNote: `from the app's folder${changedToo(found.changed)}` } : { commit: notKnown };
    }
    const port = localPort(baseUrl);
    if (port === undefined)
        return { commit: notKnown };
    const app = process.platform === "linux" ? onLinux(port) : process.platform === "darwin" ? onMac(port) : undefined;
    if (!app)
        return { commit: notKnown };
    const only = without(proofs, app.folder);
    const found = commitIn(app.folder, only);
    if (!found)
        return { commit: notKnown, folder: app.folder };
    const older = movedSince(app.folder, app.pid, only) ? ". The app was started before this commit was there, so it may still run an earlier one" : "";
    return { commit: found.commit, commitNote: `from the folder the app ran in on this computer${changedToo(found.changed)}${older}`, folder: app.folder };
}
/** The same without how it is known: "commit a1b2c3d (which had changes not committed yet)". */
export function shortVersionText({ commit, commitNote }) {
    const doubt = (commitNote ?? "").replace(/^(as given when it was recorded|from the app's folder|from the folder the app ran in on this computer)[,.]?\s*/, "");
    return `commit ${commit}${doubt ? ` (${doubt})` : ""}`;
}
/** "commit a1b2c3d (from the app's folder)" or "commit not known". */
export function versionText({ commit, commitNote }) {
    return `commit ${commit}${commitNote ? ` (${commitNote})` : ""}`;
}
/** "staging · https://… · commit a1b2c3d". */
export function whereText(at, version = versionText(at)) {
    return `${at.against} · ${at.baseUrl ? `${at.baseUrl} · ` : ""}${version}`;
}
