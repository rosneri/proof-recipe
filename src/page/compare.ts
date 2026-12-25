/**
 * The variations of one claim: together under it, each a click away, and side by side, step by
 * step. Plain JavaScript, run by the page.
 */
export const compareSource: string = String.raw`
function titleCase(name) {
  return String(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_\-.]+/).filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
function variationName(scenario) {
  return (scenario && (scenario.title || titleCase(scenario.name))) || "";
}
function toneOf(flows) {
  const tones = flows.map((flow) => came(flow).tone);
  return tones.includes("bad") ? "bad" : tones.every((tone) => tone === "good") ? "good" : "none";
}
const provedOf = (flows) => flows.filter((flow) => !flow.old && flow.verdict === "proved").length;

/** The variations beside each other: a row for each step, so the same step stands at the same height. */
function comparisonOf(claim, pick) {
  const { entries } = claim;
  const table = box("compare");
  table.style.setProperty("--columns", String(entries.length));
  table.setAttribute("role", "table");
  table.setAttribute("aria-label", "The variations side by side");
  const cells = (className, make) => { const row = box("row " + className); row.setAttribute("role", "row"); entries.forEach((entry) => { const cell = make(entry); cell.setAttribute("role", "cell"); row.append(cell); }); table.append(row); return row; };
  const params = entries.map((entry) => Object.entries((entry.flow.scenario || {}).params || {}));
  const differs = (key, value) => params.some((each) => JSON.stringify(Object.fromEntries(each)[key]) !== JSON.stringify(value));
  cells("names", (entry) => {
    const open = action("", "open", () => pick(entry));
    open.append(resultSign(entry.flow), text("span", " " + entry.name));
    const cell = box("cell", open);
    const own = Object.entries((entry.flow.scenario || {}).params || {}).filter(([key, value]) => differs(key, value));
    if (own.length) cell.append(text("p", paramsOf(own), "mute"));
    if (entry.flow.error && came(entry.flow).tone !== "good") cell.append(text("p", entry.flow.error, came(entry.flow).tone));
    return cell;
  });
  const steps = entries.map((entry) => stepsOf(entry.flow).filter((step) => step.title));
  const longest = Math.max(0, ...steps.map((each) => each.length));
  const forksAt = entries[0].flow.scenario.forksAt;
  const stepRow = (at, into) => {
    const row = cells("steps", (entry) => {
      const step = steps[entries.indexOf(entry)][at];
      // The title, the picture and the checks each stand at one height across the row.
      const cell = box("cell"), view = box("view-at"), said = box("saids");
      if (!step) { cell.append(text("p", "Nothing more", "mute"), view, said); return cell; }
      const own = step.events.map((each) => each.event);
      const pictured = own.filter((event) => event.shot).pop();
      const differs = steps.some((each) => !each[at] || each[at].title.text !== step.title.text);
      const go = action("", "st" + (differs ? " diff" : ""), () => pick(entry, pictured || step.title));
      go.append(text("span", at + 1 + ". " + step.title.text));
      cell.append(go, view, said);
      if (pictured) { const image = picture(pictured.shot, "The page at: " + pictured.text); image.loading = "lazy"; image.addEventListener("click", () => pick(entry, pictured)); view.append(image); }
      own.filter((event) => isCheck(event) && !isRetried(entry.flow, event)).forEach((event) => { const go = action("", "said" + (event.kind === "fail" ? " fail" : ""), () => pick(entry, event)); go.append(sign(event), text("span", event.text)); said.append(go); });
      return cell;
    });
    if (into) into.append(row);
  };
  if (forksAt > 0) {
    const same = document.createElement("details");
    same.append(text("summary", forksAt === 1 ? "The first step is the same in all of them" : "The first " + forksAt + " steps are the same in all of them"));
    same.className = "same";
    for (let at = 0; at < forksAt; at += 1) stepRow(at, same);
    table.append(same);
  }
  for (let at = forksAt || 0; at < longest; at += 1) stepRow(at);
  return table;
}

/** A claim with its variations as one proof. */
function claimView(claim) {
  const section = document.createElement("section");
  section.className = "claim";
  section.id = "group-" + claim.entries[0].number;
  const flows = claim.entries.map((entry) => entry.flow);
  const title = text("h2", claim.name);
  title.tabIndex = -1;
  const top = box("claim-top", text("p", { bad: "✕ ", good: "✓ ", none: "– " }[toneOf(flows)] + provedOf(flows) + " of " + many(flows.length, "variation") + " proved", "came " + toneOf(flows)), title);
  const tabs = box("tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Variations");
  const holder = box("panels");
  const panels = new Map();
  const buttons = [];
  const compare = { compare: true, name: "Compare all" };
  const panelOf = (entry) => {
    if (!panels.has(entry)) {
      const view = entry.compare ? comparisonOf(claim, (to, event) => { claim.pick(to); if (event && to.player) to.player.toEvent(event); }) : proofView(entry);
      const panel = entry.compare ? box("", view) : view;
      panel.setAttribute("role", entry.compare ? "region" : "tabpanel");
      panel.setAttribute("aria-label", entry.name);
      panels.set(entry, panel);
      holder.append(panel);
    }
    return panels.get(entry);
  };
  claim.pick = (entry) => {
    claim.entries.forEach((each) => { if (each.player) each.player.stop(); });
    const panel = panelOf(entry);
    panels.forEach((each) => { each.hidden = each !== panel; });
    claim.now = entry;
    buttons.forEach(({ button, entry: of }) => { button.classList.toggle("on", of === entry); button.setAttribute("aria-selected", String(of === entry)); button.tabIndex = of === entry ? 0 : -1; });
    if (entry.player) entry.player.open();
    moved();
  };
  [...claim.entries, compare].forEach((entry) => {
    const button = action("", "tab" + (entry.compare ? " all" : ""), () => claim.pick(entry));
    button.setAttribute("role", "tab");
    if (entry.compare) button.append("⇄ Compare all"); else button.append(resultSign(entry.flow), " " + entry.name);
    buttons.push({ button, entry });
    tabs.append(button);
  });
  tabs.addEventListener("keydown", (key) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[key.key];
    // After a mouse click on a tab the arrows go from check to check, as everywhere.
    if (!step || key.shiftKey || byPointer) return;
    key.stopPropagation();
    key.preventDefault();
    const at = buttons.findIndex(({ entry }) => entry === claim.now);
    const next = buttons[(at + step + buttons.length) % buttons.length];
    claim.pick(next.entry);
    next.button.focus();
  });
  section.append(top, tabs, holder);
  /** All of them on the page, for paper. */
  claim.all = () => claim.entries.forEach((entry) => { panelOf(entry).hidden = entry !== claim.now; });
  claim.pick(claim.entries.find((entry) => came(entry.flow).fails) || claim.entries[0]);
  return section;
}
`;
