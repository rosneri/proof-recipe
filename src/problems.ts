import type { Page } from "@playwright/test";
import { addressRule, type Addresses } from "./address.js";
import type { AppProblem } from "./types.js";

/** What the app itself does wrong while a proof runs: kept quiet, or shown beside a failure. */

const most = 50;

/** `url` as it is written for a reader of `page`: one on the page's own host is written as its path. */
export function addressOn(page: Page, url: string, rule: Addresses): string {
  try {
    const { protocol, host, pathname, search } = new URL(url);
    if (protocol !== "http:" && protocol !== "https:") return `${protocol}…`;
    const here: boolean = URL.canParse(page.url()) && new URL(page.url()).host === host;
    return rule(here ? `${pathname}${search}` : url).replace(/^https?:\/\//, "");
  } catch {
    return "an address";
  }
}

function short(text: string, rule: Addresses): string {
  const line: string = rule(text.split("\n")[0]!.trim());
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/** The browser stops the masks of a frame that may run no scripts, and says so as an error of the page. */
function isOurs(text: string): boolean {
  return /^Blocked script execution in 'about:(srcdoc|blank)'/.test(text);
}

export class Problems {
  readonly list: AppProblem[] = [];
  /** A page is gone, so whatever the flow did next failed because of it. */
  crashed = false;

  constructor(/** `at` is the runner's clock, in milliseconds. */
    private readonly now: () => { at: number; step: number },
    private readonly rule: Addresses = addressRule(),
  ) {}

  private add(actor: string, kind: AppProblem["kind"], text: string): void {
    const { at, step } = this.now();
    const known: AppProblem | undefined = this.list.find((each) => each.step === step && each.actor === actor && each.kind === kind && each.text === text);
    if (known) known.times = (known.times ?? 1) + 1;
    else if (this.list.length < most) this.list.push({ at, step, actor, kind, text });
  }

  follow(actor: string, page: Page): void {
    page.on("pageerror", (error) => this.add(actor, "page error", short(error.message || String(error), this.rule)));
    page.on("crash", () => {
      this.crashed = true;
      this.add(actor, "page error", "The page crashed");
    });
    page.on("console", (message) => {
      // The browser repeats each failed request here, without saying which.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource") && !isOurs(message.text())) this.add(actor, "console error", short(message.text(), this.rule));
    });
    page.on("requestfailed", (request) => {
      const why: string = request.failure()?.errorText ?? "failed";
      // A request given up because the page moved on is not the app's fault.
      if (why !== "net::ERR_ABORTED") this.add(actor, "failed request", `${request.method()} ${addressOn(page, request.url(), this.rule)}: ${why.replace("net::", "")}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400 && !/\/favicon\.ico$/.test(new URL(response.url()).pathname)) {
        this.add(actor, "failed request", `${response.request().method()} ${addressOn(page, response.url(), this.rule)}: ${response.status()}`);
      }
    });
  }
}
