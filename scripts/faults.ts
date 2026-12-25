/**
 * The ten faults the review planted in the player and the export. Eight went unseen by every check
 * there was. `npm run planted` plants each one again and expects the checks to fail.
 */
export interface Fault {
  name: string;
  /** Which page's script it goes into. */
  where: "player" | "export";
  /** Must stand exactly once in that script. */
  from: string;
  to: string;
}

export const faults: Fault[] = [
  { name: "no slowing down at checks", where: "player", from: "video.playbackRate = near ? Math.min(0.25, Number(speed.value)) : Number(speed.value);", to: "video.playbackRate = Number(speed.value);" },
  { name: "server rows under the wrong step", where: "player", from: "const own = flow.trail.filter((entry) => entry.step === step.number);", to: "const own = flow.trail.filter((entry) => entry.step === step.number + 1);" },
  { name: "the severity filter hides a failed check", where: "player", from: '!isCheck(event) || event.kind === "fail" || chosen.has(severityOf(event));', to: "!isCheck(event) || chosen.has(severityOf(event));" },
  { name: "Space does not play", where: "player", from: 'event.key === " " && event.target.tagName !== "BUTTON"', to: "false" },
  { name: "a failed step is not marked", where: "player", from: 'step.box.classList.toggle("fail", step.events.some(({ event }) => event.kind === "fail" && event.at <= time));', to: "" },
  { name: "the other person's recording is gone", where: "player", from: "for (const cut of cuts) if (cut.at <= time + 1e-6) page = cut.page;", to: "" },
  { name: "a name that does not exist", where: "player", from: "clock.textContent = when(time);", to: "clock.textContent = whenever(time);" },
  { name: "a step number out of range", where: "export", from: "entry.step === steps[now].number", to: "entry.step === steps[now + 1].number" },
  { name: "the export shows another step's server rows", where: "export", from: "entry.step === steps[now].number", to: "entry.step === steps[now].number - 1" },
  { name: "the export never shows why it failed", where: "export", from: '$("error").hidden = !flow.error || !flow.events.some((event) => event.kind === "fail" && event.at <= time);', to: '$("error").hidden = true;' },
];

/** The page with the fault named in PROOF_FAULT planted in it; as it is without one. */
export function planted(page: string, where: Fault["where"]): string {
  const fault: Fault | undefined = faults.find((each) => each.name === process.env.PROOF_FAULT);
  if (!fault || fault.where !== where) return page;
  const parts: string[] = page.split(fault.from);
  if (parts.length !== 2) throw new Error(`The fault "${fault.name}" fits in ${parts.length - 1} places of the ${where}: bring scripts/faults.ts up to date.`);
  return parts.join(fault.to);
}
