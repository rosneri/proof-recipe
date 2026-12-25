/**
 * Side by side, step by step: the variations of one claim, and a proof with its recording of the
 * version before. Plain JavaScript, run by the page.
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

/**
 * Recordings beside each other: a row for each step, so the same step stands at the same height. With
 * changes, of a proof before and now, the steps are matched by what they say.
 */
function comparisonOf(entries, pick, label, changes) {
  const table = box("compare");
  table.style.setProperty("--columns", String(entries.length));
  table.setAttribute("role", "table");
  table.setAttribute("aria-label", label);
  const cells = (className, make) => { const row = box("row " + className); row.setAttribute("role", "row"); entries.forEach((entry) => { const cell = make(entry); cell.setAttribute("role", "cell"); row.append(cell); }); table.append(row); return row; };
  const params = entries.map((entry) => Object.entries((entry.flow.scenario || {}).params || {}));
  const differs = (key, value) => params.some((each) => JSON.stringify(Object.fromEntries(each)[key]) !== JSON.stringify(value));
  cells("names", (entry) => {
    const open = action("", "open", () => pick(entry));
    open.append(resultSign(entry.flow), text("span", " " + entry.name));
    const cell = box("cell", open);
    const own = Object.entries((entry.flow.scenario || {}).params || {}).filter(([key, value]) => differs(key, value));
    if (own.length) cell.append(text("p", paramsOf(own), "mute"));
    if (changes) cell.append(whereOf(entry.flow));
    if (entry.flow.error && came(entry.flow).tone !== "good") cell.append(text("p", entry.flow.error, came(entry.flow).tone));
    return cell;
  });
  // First what was done before any step, and then the steps.
  const steps = entries.map((entry) => { const all = stepsOf(entry.flow); return [all.find((step) => !step.title), ...all.filter((step) => step.title)]; });
  const checksIn = (step) => (step ? step.events.map((each) => each.event).filter(isCheck) : []);
  const rows = (changes ? changes.steps : Array.from({ length: Math.max(0, ...steps.map((each) => each.length - 1)) }, (_, at) => entries.map(() => at))).map((row) => row.map((place) => (place === null ? null : place + 1)));
  const marks = changes ? [changes.before, changes.now] : [];
  const forksAt = changes ? 0 : entries[0].flow.scenario.forksAt;
  const stepRow = (at, into) => {
    const row = cells("steps", (entry) => {
      const column = entries.indexOf(entry), place = at < 0 ? 0 : rows[at][column];
      const step = place === null ? undefined : steps[column][place];
      // The title, the picture and the checks each stand at one height across the row.
      const cell = box("cell"), view = box("view-at"), said = box("saids");
      if (!step) { cell.append(text("p", at < 0 ? "Nothing before the first step" : changes ? changes.missing[at] : "Nothing more", "mute"), view, said); return cell; }
      const own = step.events.map((each) => each.event).filter((event) => event !== step.title);
      // A step's own picture is from before anything was done in it. The next step begins with what came of it.
      const following = steps[column][place + 1];
      const pictured = own.filter((event) => event.shot).pop() || [following && following.title, step.title].find((event) => event && event.shot);
      const differs = steps.some((each, other) => { const same = at < 0 ? each[0] : rows[at][other] === null ? undefined : each[rows[at][other]]; return !same || (at >= 0 && same.title.text !== step.title.text); });
      const go = action("", "st" + (differs ? " diff" : ""), () => pick(entry, pictured || step.title || own[0]));
      go.append(text("span", step.title ? place + ". " + step.title.text : "Before the first step"));
      cell.append(go, view, said);
      if (pictured) { const image = picture(pictured.shot, "The page at: " + pictured.text); image.loading = "lazy"; image.addEventListener("click", () => pick(entry, pictured)); view.append(image); }
      own.filter((event) => isCheck(event) && !isRetried(entry.flow, event)).forEach((event) => { const go = action("", "said" + (event.kind === "fail" ? " fail" : ""), () => pick(entry, event)); go.append(sign(event), text("span", event.text)); const mark = (marks[column] || {})[entry.flow.events.indexOf(event)]; if (mark) { go.classList.add("changed"); go.append(text("b", mark)); } said.append(go); });
      return cell;
    });
    if (into) into.append(row);
  };
  if (steps.some((each) => checksIn(each[0]).length)) stepRow(-1);
  if (forksAt > 0) {
    const same = document.createElement("details");
    same.append(text("summary", forksAt === 1 ? "The first step is the same in all of them" : "The first " + forksAt + " steps are the same in all of them"));
    same.className = "same";
    for (let at = 0; at < forksAt; at += 1) stepRow(at, same);
    table.append(same);
  }
  for (let at = forksAt || 0; at < rows.length; at += 1) stepRow(at);
  return table;
}

/** Under a proof that has one, its recording of the version before: to watch, or side by side with it. */
function beforeAndNow(entry, player, rest) {
  const { flow } = entry;
  const { changes } = told.get(flow);
  const at = befores.get(flow);
  const old = { flow: run.flows[at], number: at, name: "Before", group: true, of: entry, slug: entry.slug + "/before" };
  const holder = box("panels");
  const now = box("", ...rest);
  let before = null, both = null, shown = null;
  const views = {
    both: () => (both = both || comparisonOf([old, { ...entry, name: "Now" }], (to, event) => {
      show(to === old || to.flow === old.flow ? "before" : "now");
      const { player: its } = to.flow === old.flow ? old : entry;
      if (event && its) its.toEvent(event);
    }, "Before and now side by side", changes)),
    before: () => { if (!before) before = proofView(old); return before; },
    now: () => now,
  };
  const tabs = box("tabs");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Before and now");
  const buttons = [["before", resultSign(old.flow), " Before"], ["now", resultSign(flow), " Now"], ["both", "", "⇄ Compare"]].map(([kind, sign, name]) => {
    const button = action("", "tab", () => show(kind));
    button.append(sign, name);
    tabs.append(button);
    return { kind, button };
  });
  function show(kind) {
    if (shown === kind) return;
    [player, old.player].forEach((each) => { if (each) each.stop(); });
    const view = views[kind]();
    if (!view.parentNode) holder.append(view);
    [now, before, both].forEach((each) => { if (each) each.hidden = each !== view; });
    buttons.forEach((each) => { each.button.classList.toggle("on", each.kind === kind); each.button.setAttribute("aria-pressed", String(each.kind === kind)); });
    const its = kind === "before" ? old.player : kind === "now" ? player : null;
    if (its && shown !== null) { its.open(); handTo(its); }
    shown = kind;
    entry.comparing = kind === "both";
  }
  /** Opens the one before, for a link to it. */
  entry.beforeOf = () => { show("before"); return old; };
  show("now");
  return box("versions", text("p", changes.said, "changed-said"), tabs, holder);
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
      const view = entry.compare ? comparisonOf(claim.entries, (to, event) => { claim.pick(to); if (event && to.player) to.player.toEvent(event); }, "The variations side by side") : proofView(entry);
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
