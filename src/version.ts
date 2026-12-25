import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, readlinkSync } from "node:fs";

/** Finds which version of the app a proof ran against, or says that it isn't known. */

export interface Version {
  /** A commit, or `notKnown`. */
  commit: string;
  /** How that is known, in words. */
  commitNote?: string;
}

export const notKnown = "not known";

export interface Asked {
  baseUrl: string;
  /** Said by whoever started the run. */
  commit?: string;
  /** The app's folder on this machine, when they said that. */
  appFolder?: string;
}

/** A git hook, for one, says which repo git is in. The app's is asked for by its folder. */
const { GIT_DIR: _, GIT_WORK_TREE: __, GIT_INDEX_FILE: ___, GIT_PREFIX: ____, ...elsewhere } = process.env;

function run(command: string, args: string[]): string | undefined {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5_000, env: elsewhere }).trim();
  } catch {
    return undefined;
  }
}

function commitIn(folder: string): { commit: string; changed: boolean } | undefined {
  const commit: string | undefined = run("git", ["-C", folder, "rev-parse", "--short", "HEAD"]);
  if (!commit) return undefined;
  return { commit, changed: Boolean(run("git", ["-C", folder, "status", "--porcelain"])) };
}

/** The port, when the address is this machine. */
export function localPort(baseUrl: string): number | undefined {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return undefined;
  }
  if (!/^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/.test(url.hostname)) return undefined;
  return Number(url.port || (url.protocol === "https:" ? 443 : 80));
}

/** The folder of the program that listens on `port`, on Linux. */
function folderOnLinux(port: number): string | undefined {
  const inodes = new Set<string>();
  for (const table of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let lines: string[] = [];
    try {
      lines = readFileSync(table, "utf8").split("\n").slice(1);
    } catch {
      continue;
    }
    for (const line of lines) {
      const [, local, , state, , , , , , inode] = line.trim().split(/\s+/);
      if (state === "0A" && inode && parseInt(local?.split(":").at(-1) ?? "", 16) === port) inodes.add(`socket:[${inode}]`);
    }
  }
  if (inodes.size === 0) return undefined;
  for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
    try {
      const open: string[] = readdirSync(`/proc/${pid}/fd`);
      for (const each of open) {
        let link = "";
        try {
          link = readlinkSync(`/proc/${pid}/fd/${each}`);
        } catch {
          // Closed since it was listed.
        }
        if (inodes.has(link)) return readlinkSync(`/proc/${pid}/cwd`);
      }
    } catch {
      // Someone else's program.
    }
  }
  return undefined;
}

function folderOnMac(port: number): string | undefined {
  const pid: string | undefined = /^p(\d+)$/m.exec(run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fp"]) ?? "")?.[1];
  return pid && /^n(.+)$/m.exec(run("lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"]) ?? "")?.[1];
}

export function versionOf({ baseUrl, commit, appFolder }: Asked): Version {
  if (commit) return { commit, commitNote: "as given when it was recorded" };
  const changedToo = (changed: boolean): string => (changed ? ", which had changes not committed yet" : "");
  if (appFolder) {
    const found = commitIn(appFolder);
    return found ? { commit: found.commit, commitNote: `from the app's folder${changedToo(found.changed)}` } : { commit: notKnown };
  }
  const port: number | undefined = localPort(baseUrl);
  if (port === undefined) return { commit: notKnown };
  const folder: string | undefined = process.platform === "linux" ? folderOnLinux(port) : process.platform === "darwin" ? folderOnMac(port) : undefined;
  const found = folder === undefined ? undefined : commitIn(folder);
  return found ? { commit: found.commit, commitNote: `from the folder the app ran in on this computer${changedToo(found.changed)}` } : { commit: notKnown };
}

/** "commit a1b2c3d (from the app's folder)" or "commit not known". */
export function versionText({ commit, commitNote }: Version): string {
  return `commit ${commit}${commitNote ? ` (${commitNote})` : ""}`;
}
