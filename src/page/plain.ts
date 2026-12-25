import { clockOf, clockText, failedAt } from "../clock.js";
import { saidOf, withoutRetries } from "../result.js";
import type { ProvenFlow } from "../types.js";

/** The proofs as plain words, for a place that runs no scripts, and until the page's script has run. */

export function escaped(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}

function itemsOf(flow: ProvenFlow): string {
  const { moments } = clockOf(flow);
  const counting = new Set(withoutRetries(flow.events));
  const steps: { title: string; said: string[] }[] = [];
  flow.events.forEach((event, index) => {
    if (event.kind === "step") {
      steps.push({ title: `${escaped(event.text)} <span class="mute">${clockText(moments[index]!)}</span>`, said: [] });
      return;
    }
    if ((event.kind !== "check" && event.kind !== "fail") || !counting.has(event)) return;
    if (steps.length === 0) steps.push({ title: "Before the first step", said: [] });
    const failed: boolean = event.kind === "fail";
    steps.at(-1)!.said.push(`<li><span class="sign ${failed ? "bad" : "good"}">${failed ? "✕" : "✓"}</span> ${escaped(event.text)}</li>`);
  });
  return steps.length === 0 ? "" : `<ol>${steps.map(({ title, said }) => `<li>${title}${said.length > 0 ? `<ul>${said.join("")}</ul>` : ""}</li>`).join("")}</ol>`;
}

/** `pictured` is the proof the page opens on, with its picture. */
export function plainOf(flows: ProvenFlow[], pictured?: { flow: ProvenFlow; picture: string }): string {
  const articles: string[] = flows
    .filter((flow) => !flow.triedAgain)
    .map((flow) => {
      const { sign, label, tone } = saidOf(flow);
      const at: string | undefined = failedAt(flow);
      const what: string | undefined = flow.scenario?.description ?? flow.description;
      return `<article><p class="came ${tone}">${sign} ${label}${at === undefined ? "" : ` at ${at}`}${flow.error ? `<span class="reason">. ${escaped(flow.error)}</span>` : ""}</p><h2>${escaped(flow.title)}</h2>${what ? `<p>${escaped(what)}</p>` : ""}${pictured?.flow === flow ? `<img alt="The page at the end of this proof" src="${escaped(pictured.picture)}">` : ""}${itemsOf(flow)}</article>`;
    });
  return `<div class="plain">${articles.join("\n")}</div>`;
}
