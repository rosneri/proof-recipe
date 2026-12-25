# Proof recipe

**Ask "prove it" and get a page you can watch.** Proof recipe runs a user flow in a real browser
and gives you one portable HTML player: the screen recording beside the steps the test took, what
was checked, the failure marked where it happened, and (optionally) what the server did under each step. One command, no ffmpeg,
no hosted service.

[![Release](https://github.com/rosneri/proof-recipe/actions/workflows/release.yml/badge.svg)](https://github.com/rosneri/proof-recipe/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22](https://img.shields.io/badge/node-22-339933.svg)
![Built on Playwright](https://img.shields.io/badge/built%20on-Playwright-2EAD33.svg)

Works with any web app, and any mobile app that has a web build (Expo web, Flutter web).

- [Quick start](#quick-start)
- [Features](#features)
- [How it works](#how-it-works)
- [Use it as a package](#use-it-as-a-package)
- [Setup](#setup)
- [Reference](#checks-and-results): checks and results, diagrams, timeline rows, the player, export, HTML captures, variations
- [Writing a good proof](#writing-a-good-proof)
- [Gotchas](#gotchas)
- [Layout](#layout)
- [Contributing](#contributing)

## Quick start

You need Node 22 and a Chromium that matches your Playwright version.

```sh
git clone https://github.com/rosneri/proof-recipe && cd proof-recipe
npm install
npx playwright install chromium   # or set PROOF_CHROMIUM to a browser you already have
npm run selftest                  # proves Harbor, a small app it ships with: no app of yours needed
```

Open the `index.html` that `selftest` prints under `out/`, or look at the committed result first: [`examples/selftest/index.html`](examples/selftest/index.html) (download that one file and open it in a browser). The self-test is a worked example of a real project: it starts Harbor, a small crew app (sign-in, a profile page, a crew list for admins), and proves five things about it, including a wrong password, a name that is too long, an admin seeing a member's change and a phone. It also shows how a known failure and a skipped proof look. To prove one of your own flows:

```sh
npm run prove -- member-updates-their-name --against staging
```

A proof is a Playwright test that narrates itself:

```ts
import { expect, test } from "proof-recipe";

test.use({ shown: "member" });

test("a member changes their display name and sees it in the header", async ({ actors, proof }) => {
  const member = await actors.open("member");

  await proof.step("Open account settings");
  await member.goto("/settings/profile");
  await proof.check("The profile form shows", expect(member.getByRole("heading", { name: "Profile" })).toBeVisible());

  await proof.step("Change the display name");
  await member.getByLabel("Display name").fill("Dana");
  await member.getByRole("button", { name: "Save" }).click();
  await proof.check("It is saved", expect(member.getByText("Saved")).toBeVisible());
});
```

The full example is `flows/web/member-updates-their-name.proof.ts`; setup for your own app is
under [Setup](#setup). Inside this repo, import from `../../src/proof` instead.

## Features

- **Video beside the steps.** Each step, hint and check is stamped with its time on the recording.
- **Green means a check held.** A check that tests nothing fails, and so does a forgotten `await`.
  Skipped, never started and known failures are said as such, never counted as proved.
- **Failures say why.** Marked at their moment, in their step, in one plain sentence, with what the
  app itself did wrong beside it.
- **One portable file.** `index.html` carries the videos, pictures and saved pages inside. Send it, attach it, open it from disk.
- **Safe to send.** One `mask` setting hides a thing everywhere. Every player says what it carries, is
  searched for the run's own secrets before you share it, and fails the run when one is found.
- **The right page.** Every person and every window is filmed. The video follows whoever acts, and a
  check is shown over the page it looked at.
- **Which version.** The player says which commit of your app was proved, and how that is known.
- **Nothing is lost.** Each proof is saved as it is recorded, so a crash or Ctrl+C keeps what there was.
- **Server lane (optional).** With a trail set up, the app's requests carry a W3C `traceparent`, so
  server work lands under the step that caused it.
- **Diagrams for free.** A sequence diagram and a page map of every flow, drawn from the run.
- **Variations.** One claim, several versions (another payment method, a refusal), side by side in the player, step by step.
- **Page captures.** The page as HTML at chosen moments, the failing check by default.
- **Made to be watched.** Real speed, with time to read each check. Clicks are marked. A link opens a proof at a
  moment, on a phone too, and full screen is for presenting.
- **Update in place.** Record one proof again, or add one, without recording the rest.
- **Video export.** Each proof as one video with its story drawn on.
- **Agent friendly.** `docs/agent-instructions.md` teaches a coding agent when and how to prove a flow.

A run writes:

```
out/20260103-0905-staging/
  index.html     the player: one portable file with the videos, pictures, saved pages, timeline and lane inside
  summary.md     the result first, then what is not proved and why, then every proof with what held; diagrams as Mermaid
  run.json       the run's data, for tools: every step, hint and check with its time and screenshot, and every page visited
  shots/         a PNG of the page in use per step, hint and check
  snaps/         that page as HTML at chosen moments (the failing check, by default)
  videos/        with PROOF_VIDEO=1 or `npm run export`: each flow as one video with its story drawn on
```

`index.html` plays on its own: send it, attach it, open it from disk. When a run has more than 150 MB of
recordings they stay beside it, and the run says so: share the whole folder then. `PROOF_INLINE=0`
always keeps the recordings and HTML captures beside it. `shots/` and `snaps/` hold the same pictures and pages as files, for tools.

While a run is going, `index.html` is already there with the proofs that have ended, marked as not
finished. If the run is killed, that is what you keep.

## How it works

1. **A proof is a Playwright test** in `flows/<project>/<name>.proof.ts`, one claim per file
   (one test, or one test per variation with `variations()`). It
   narrates itself with three calls: `proof.step("…")`, `proof.hint("…")` and
   `proof.check("…", expect(…))` ([what counts as a check](#checks-and-results)).
2. **Recording doesn't wait for a reader.** The flow runs at full speed, and the player stands still where
   there is something to read. The tool's own time is about a second for an ordinary proof.
3. **Every page is filmed.** `actors.open("member")` opens its own browser context with everything your
   config's `use` says and that person's [sign-in](#signed-in-people). Each of its pages and windows has
   its own recording, and so has Playwright's own `page`. The video begins with the first actor
   opened (or `test.use({ shown })`) and then switches to whoever acts. A check shows the page it
   looked at, and the picture of the other one when it looked at two; a check that compares only
   values shows the page used last, and says so. In the player you can stay on one person's page.
4. **The evidence is of its moment.** A check's time and picture are taken when it holds, and the time
   to read it comes after. Both are within a tenth of a second of that moment (measured on pages that
   show a clock; a window that is still opening can take a quarter of a second).
5. **The video starts on a drawn page.** An actor's recording starts after their first
   `goto` has loaded and drawn, so signing in and the first load are not in it. A first load that
   fails is recorded and the proof fails as before. A load of 5 s or more is named on the opening
   card. Every event is stamped in seconds from that start; what was said before it sits at 0 and says so. For a proof about the load itself, set
   `test.use({ videoFrom: "opened" })`. This needs Playwright 1.59 or later.
6. **Each step gets a trace id, when there is a lane to fill.** With a trail set (`PROOF_TRAIL`),
   the app's own requests to `baseURL` carry a W3C `traceparent` header, with a new trace per step
   and one for what comes before the first.
   The browser adds that one header itself: cross-site checks, redirects and the cache work as they
   do without the tool. An API on another address is tagged when you list it with
   `test.use({ stampAlso: ["https://api.example.com"] })` and it accepts the header; if it doesn't,
   its requests go untagged and the lane says so.
7. **A custom reporter assembles the run.** Workers write straight into the run's own folder, so two
   runs at once don't mix. At the end the reporter reads the server lane if there is one, puts the
   recordings inside the page, and writes the player, `summary.md` and `run.json`.
8. **The server lane is a plug-in.** Point `PROOF_TRAIL` at a module exporting
   `readTrail({ baseUrl, traceIds, from, until })`. Rows are placed by trace id, then by a sibling
   row of the same request. A row with another proof's trace is left out. A row matched by nothing but
   its time (shifted by the server's `Date` header) is set apart as "may belong to another proof". An
   answer the flow gave itself (`route.fulfill`) is shown as such. A module whose rows are made up
   exports `standIn = true`, and the player says that too.
9. **The version is the app's, not this folder's.** Say it with `--commit` (or `PROOF_COMMIT`), or
   where the app's folder is with `--app` (or `PROOF_APP`). Otherwise, for an app on this machine, it
   is the commit of the folder the app runs in, with a note when that had uncommitted changes, or when the
   app was started before that commit was there. When
   none of these works the player says "not known".

## Use it as a package

Every push to `main` is checked and built, and published to the `release` branch when its version
number is new ([what changed](CHANGELOG.md)). Another repo can depend on it and take updates by
refreshing its lockfile:

```sh
pnpm add -D proof-recipe@github:rosneri/proof-recipe#release   # or npm / yarn the same way
```

- `npx proof-recipe init` sets it up: a proof folder with a config and a first flow, and a `prove` script. It
  lists the changes first and touches nothing else. Then `npm run prove`. `npx proof-recipe --help` lists the
  commands (`init`, `prove`, `update`, `export`, `search`), and each has its own `--help`.
- A command ends with 0 when all is proved, 1 when a proof failed, 2 when something is typed or set wrong, 3 when a
  secret was found, 4 when there is no browser, and 5 when the app doesn't answer.
- `import { test, expect } from "proof-recipe"` gives the `proof` and `actors` fixtures.
- `capturePage(page, { mask })` gives the HTML capture on its own, for any Playwright page.
- Have your own fixtures that open browser contexts (personas, signed-in users)? Use the core:
  `const told = narrator(testInfo, { origin })`, hand each context to `told.watch(name, context,
  { shown, film: {} })` before its first page opens, give the test `told.proof`, then
  `const failure = await told.settle()` and `await told.hold()` before the contexts close and
  `await told.finish(shownName)` after. `film` records every page of the context; leave it out to
  record yourself and attach each recording as `<name>.webm`. Throw `failure` last if there is one:
  `settle` marks what broke and finds forgotten `await`s and proofs that check nothing.
- The reporter is `proof-recipe/reporter`. To fill the server lane from code, subclass it:
  `export default class extends ProofReporter { constructor() { super({ trail: readTrail }); } }`.

## Setup

```sh
# 1. copy this folder into your repo (e.g. apps/proof or e2e/proof), then
npm install
npx playwright install chromium      # skip if you already have a browser; or set PROOF_CHROMIUM
npm run selftest                     # proves Harbor, the app it ships with (variations, redirects, captures, two actors, phone, server lane)
npm test                             # unit tests of the run data, placement and player
```

Then:

1. **Sign-in.** Edit `flows/people.ts` for your sign-in page and roles ([how it works](#signed-in-people)).
   Credentials come from the environment
   (`PROOF_MEMBER_EMAIL`, `PROOF_MEMBER_PASSWORD`, …), never the repo. Use test accounts.
2. **Deployments.** `--against staging` proves the address in `PROOF_STAGING_URL`, and any other name works the
   same way; `--base-url` takes an address as it is. Never prove against production with real people's data.
3. **First flow.** Copy `flows/web/member-updates-their-name.proof.ts` and replace its routes,
   labels and texts. Prefer role and label locators so the steps read like the UI.
4. **Run it:** `npm run prove -- member-updates-their-name --against staging`. It exits non-zero
   if any flow failed or never ran, after writing the player ([results](#checks-and-results)).
   A flow name that doesn't exist stops it, with the closest match.
5. **Optional server lane.** Try it with the stand-in: `PROOF_TRAIL=examples/trail-fake.ts`.
   Its rows are labelled as made up. For real rows either (a) build a staff-only, read-only, window-limited endpoint over your audit
   log (`examples/server-trail.ts`) and use `examples/trail-http.ts`, or (b) if you run
   OpenTelemetry/Sentry/Datadog, query spans by trace id there: they already read `traceparent`.
6. **Tell your agent.** Paste `docs/agent-instructions.md` into AGENTS.md / CLAUDE.md.

An agent can do all of this for you: the Claude Code skill in `skills/install-proof-recipe/` installs
proof-recipe beside an existing project (never inside its repo), configures it, and runs a first proof.
Copy that folder to `~/.claude/skills/`.

## Checks and results

A check is green only when it tested something and all of it held:

```ts
await proof.check("The plan is Pro", expect(page.locator("#plan")).toHaveText("Pro"));
await proof.check("Both are saved", async () => {          // several at once
  await expect(page.getByText("Saved")).toBeVisible();
  expect(await planOf("ada")).toBe("pro");
});
await proof.check("The order arrived", page.waitForResponse("**/orders"));   // a wait for something named
await proof.check("The receipt adds up", () => { assert.equal(sum, 42); return true; });   // another library: give back true
```

A click, a pause, a page load, a bare element or a value nobody compares tests nothing: the proof
fails at that line and the message shows what to write. So does an `await` forgotten on a check, a
step, or an assertion inside a check. A soft check (`expect.soft`) that fails is red and fails the
proof, and the flow goes on. The tool can't know whether a check's name says what it tests; that is
for you to read.

A step can hold its work, and gives back what the work gives back:
`const order = await proof.step("Pay", () => pay(member))`.

| Result | When | Does the command fail? |
| --- | --- | --- |
| Proved | Every check held. "On the 2nd try" when your config retries; the first try is one click away | No |
| Failed | A check didn't hold, or something broke on the way | Yes |
| Nothing checked | The proof has no checks | Yes |
| Did not run | Chosen but never started, with the reason (its setup failed, the run stopped early) | Yes |
| Stopped | The run was cut off before the proof ended | Yes |
| Skipped | `test.skip` or `test.fixme`, with its reason | No |
| Known failure | Marked with `test.fail`, and a check failed. If it broke outside a check, or held after all, it is Failed | No |

The player, `summary.md`, the exported video, the terminal and the exit code say the same, whether
you use `npm run prove` or Playwright itself. Tests that don't use `proof` aren't counted; if any
failed, one line says so.

A failure is marked where it happened, a missing button or a thrown error too. A click or a wait
that can't be done gives up after 10 seconds instead of using up the whole test; your own
`actionTimeout`, or a `timeout` on the call, wins. Page errors, console errors and failed requests
of the app are listed beside the result.

Say what a proof leaves out with `proof.notCovered("Paying by invoice")`: it is listed next to the
result, so nobody reads more into it.

## Diagrams of each proof

Each flow gets two diagrams, drawn from what the run recorded, with nothing to write in the test:

- **Sequence.** One band per step, a lifeline per actor, then `app` and `test`. Arrows are the
  pages the step's actor opened and the server lane's rows under that step. Reads fold into one
  arrow, except one that was refused or failed: that has its own, in red. Writes are bold. Rows from
  `proof.track` / `proof.note` sit on the dashed `test` lifeline; checks are ticks (or a cross) on
  the actor's lifeline.
- **Pages.** A lane per actor with each page it landed on, in order, ids folded (`/orders/:id`).
  Edges carry the step that moved it; a redirect is dashed and names the addresses it went
  through. Each page has its picture, or says that there is none, and lists its checks: the ones that
  did not hold first, and how many more held.

The player shows them under the video (click any part, or reach it with Tab and press Enter, to go to its
moment), and `summary.md` has them as Mermaid blocks, which GitHub draws in PRs and comments. To get them, the narrator records each
actor's main-frame navigations (with redirect chains) and which actor acted in each step: the one
the test names with `proof.step("…", { actor: "admin" })`, else the first to navigate or send a
non-GET request, else the first to send anything, else the previous step's.

## Timeline rows from the test

Where the server lane can't see something (another system, a job you trigger, a check in the
database), the test puts it on the timeline itself, under the current step, marked as from the
test (a dashed dot in the player):

```ts
const order = await proof.track("create_order", () => api.createOrder(cart), {
  effect: "write",
  result: (created) => ({ order: created.id }),
});
proof.note("email_sent", { to: "member", subject: "Your receipt" });
```

`track` times the call, records `done` or `failed` with the error's first line, returns the value
and rethrows the error. `note` records a fact with optional details and an effect (`note` by
default; `read` rows fold like the server's reads). Use them as a stand-in until the real system
feeds the lane, and remove them once it does.

## Watching a proof

The player opens on one proof: the one that failed, when there is one. Its first screen says what came of
it and why, the claim, the app's version, where and when, and has one Play button over a picture of the
app. **All proofs** (or L) lists every proof with its result, what is not proved first. **All on one
page** (or F) shows them under each other and keeps your place. The browser's tab says the result too.

Give a test a description with `test("…", { annotation: { type: "description", description: "…" } }, …)`;
a variation takes it from its `variations()` entry. It shows on that first card, with what held and what
is not covered.

**You set the pace.** 1× is the recording's real speed. It stands still on each check long enough to
read it, and the time you see counts that, so a moment has the same time in the player, in a link, in
`summary.md` and in the exported video. Turn holding off in the settings and playing skips the holds; the
times stay as they are.

**Nothing covers what is checked.** The step and the check of the moment are said once, under the recording.
At each click and each field that is typed in, the recording stands still for a moment and a pointer or a frame
shows the place. The player draws them: nothing is added to your page or its evidence, and your app does not
wait. What is typed is never read. When the recording didn't catch the page as it was at that moment, because
it had only just scrolled or come, a picture the browser drew then is shown in its place. The settings turn it off.

Keys, wherever the focus is (`?` lists them):

| Key | What it does |
| --- | --- |
| Space | Play or pause. On a button you came to with Tab, it presses the button |
| ← → | Previous or next check |
| Shift + ← → | One frame back or forward |
| ↑ ↓ | Previous or next proof, when one is shown at a time |
| [ ] | Previous or next variation |
| F | One proof at a time, or all on one page |
| P | Full screen, for presenting: the caption, the timeline and the keys stay |
| L | The list of all proofs |
| C | Copy a link to this moment |

**Point at a moment.** On a web address, C (or ⧉ beside a check or step) copies a link that opens the proof
stopped right there. In a file from your disk it copies words instead: "Grace's profile, check 3, at 0:42".

**Settings** (⚙) has the rest: which marks are on the timeline, one frame back or forward, the caption, and the
saved page. They are remembered in that browser.

**Run this yourself**, under the video, gives the command that records this one proof again, and the version
it was recorded on.

It works on a phone, by keyboard and with a screen reader, in light or dark as your system is set. A 62 MB
player opens in under a second. Where a page may not run scripts (a preview in a chat, some CI hosts), the
file still shows the results, the steps, the checks and a picture, and says to download it.

Say how much a check matters with `proof.check("…", expect(…), { severity: "critical" })`
(`"critical"`, `"major"` or `"minor"`; no severity counts as `"major"`). When a proof has any, its
settings can leave out Critical, Major or Minor: those lose their marks and rows, playing doesn't stop
at them, and the steps say how many are hidden. A failed check always stays.

## Updating chosen proofs in a player

After a change that touches one thing, record only that and put it into the player you already have:

```sh
npm run prove -- checkout --grep paypal --into path/to/player   # record and update in one go
npm run update -- path/to/player out/20260103-0905-local        # or update from a run you already have
npm run update -- path/to/player --remove "refund"              # take a proof out
```

`path/to/player` is the folder with its `index.html` (or the file itself); a wrong path stops the command
before anything is recorded. A proof the player already has (the same test: project, file and full
title) is replaced where it stands when the new recording is newer, a new one is added at the end, and
every other proof keeps its recording. The player's headline is then about the proofs just recorded. It
counts the ones it kept apart, and each of those says when it was recorded and of which version. After you
rename a test the player has both: they say that one may be the other, and `--remove` takes the old one out. `summary.md` and `run.json` are rewritten to match; paragraphs you added above the
line that says so in `summary.md` are kept. The new files are all in place before the page changes, and what it no longer shows is moved to
`replaced/`, not deleted. A proof that was skipped or never started this time keeps its earlier recording,
and says so; one that ran and failed replaces the old proof. An update that fails fails the command.
`--remove` takes a proof's title, flow file name, variation or `flow/variation`. With the package,
set `PROOF_INTO` (or the reporter's `into` option), or call `updateProofs` from `proof-recipe`.

A player made before 1.0.0 is marked "Made before honest results": its green didn't have to mean what it
means now, so its proofs are counted apart until you record them again. Updating it also cleans its
saved pages. The player as it was is kept in `<player>.replaced/` beside it, which has its own
`.gitignore`; delete it when you don't need it.

## What a player carries

A player has recordings, pictures and pages of a signed-in app in it. So each one says what it
carries, on its first screen, in `summary.md` and in the terminal: its size, who was signed in, what was
masked, what could not be read, and whether a secret was found.

**Hide it.** One setting covers the recording, the pictures, the saved pages, the video and every text:

```ts
test.use({ mask: [
  "[data-secret]",                                    // an element, and its text wherever else it appears
  { selector: "#recovery-code", name: "recovery code" },  // named in the contents list
  { value: process.env.API_KEY!, name: "API key" },   // a value, wherever it is shown
] });
```

Of an element with several texts in it, only those with a digit or an @ are covered elsewhere on the page: a
masked card has ordinary headings too. What is typed into a password field is always hidden. The mask is on before the first frame is
kept, and changes only how the page looks: a hidden field can still be filled. A selector that is written
wrong stops the proof, one that matched nothing is reported, and a value too short or too common to
hide in texts is listed by name. The words drawn inside a picture, a video or a canvas can't be hidden by
value, nor can text that a style sheet writes by itself or that is in a closed shadow root of the page's HTML:
mask the element around it.

**Addresses.** Tokens and the values of parameters are left out of every address the tool writes. To keep
some, name them: `test.use({ safeParams: ["id", "tab"] })`.

**It is searched.** Before the run ends, everything written is searched for the run's own passwords,
cookies, tokens and masked values, as they are and encoded. When one is found the player says
"Not safe to send" with the place, and the command fails, also when every check held. Things that only look like
a secret are listed as a warning. If a found one is harmless, say so by the name it was given:
`npm run prove -- <flow> --harmless 'cookie "theme"'` (or `PROOF_HARMLESS`). The player then says that you did.
That word is about the proofs of that run only.
To look at a player you already have: `npm run search -- path/to/player`.

Passwords and keys in the environment (`MEMBER_PASSWORD`, `API_KEY`) are searched for too, also when a kept
sign-in was used and nobody typed them. When none of them is the one it was made with, the player says whose
password it could not search for.
A run that was cut off says that it was not searched.

Pictures and recordings can't be searched, only masked. Playwright's own output (its reports, traces and
`test-results/`) isn't touched by any of this: don't send those.

## Signed-in people

`signedIn` in `proof.config.ts` says how each person signs in; `flows/people.ts` has the example:

```ts
signedIn: {
  member: {
    account: process.env.PROOF_MEMBER_EMAIL,
    async signIn(page) { await page.goto("/sign-in"); /* … */ await page.waitForURL("**/home"); },
  },
}
```

`actors.open("member")` then starts signed in. Signing in happens on a page that isn't filmed, and what it
leaves in the browser is kept in `.auth/` for an hour (`freshFor`), per address and account, so another
deployment or another account never gets the wrong one. When the app sends a person to its sign-in page
anyway, the tool signs in once more. Each act of a sign-in may take 10 seconds, loading a page 20, and one that fails is given as the
reason, with the page it was left on. `.auth/` is readable only by you and has its own `.gitignore`. A path to a
storage state you saved yourself works too; the proof stops with the reason when it is for another
address or has run out.

## Exporting a proof as a video

For a place that takes a video but not a page (Slack, a ticket, a slide), export each flow as one
`.webm` with its story drawn on: the recording, the latest check (or failure) captioned over it,
a side panel with the steps (done ✓, current, failed ✕), the failure's message and what the
server did in the current step, and a timeline with every mark and the playhead along the
bottom. It opens on a card with the claim, the result and the version, for 3 to 8 seconds. After that it runs by
the player's clock: real speed, standing still at each click, and on each check long enough to read it.

```sh
PROOF_VIDEO=1 npm run prove -- member-updates-their-name   # export as part of the run
npm run export                                             # or afterwards, from the newest run in out/
npm run export -- out/20260103-0905-staging --failed --size 1280x720 --no-panel
```

Options: `--flow <text>` (only flows whose name or title contains it), `--failed`, `--no-panel`
(captions and timeline only), `--no-hold` (don't stand still at checks and clicks), `--size WxH` (default 1920x1080; the layout scales with
the height) and `--fps` (default 25). From code: `exportRun(browser, folder, run, options)` or
`exportFlow(browser, flow, recording, options)` from `proof-recipe/export`, or
`new ProofReporter({ video: true })`.

It needs no ffmpeg. Chromium opens an export layout of the flow, seeks the recording one frame at
a time and screenshots it, and WebCodecs in the same browser encodes VP9, which `src/webm.ts`
writes as a seekable WebM. Pages film separate parts at once (one per core, up to four), so a
flow takes about its own length to export on four cores. The output is WebM only: it plays in
Chrome, Firefox, Edge, Slack and GitHub; convert it if you need MP4 for Safari or PowerPoint. The
video follows whoever acts, as the player does.

## The page as HTML

A screenshot shows the page; an HTML capture lets you read it: select and search its text, see
the values in its fields, open it in a tab and inspect it. Ask for one at any moment:

```ts
await proof.snapshot("Cart before paying");
```

and choose which other moments are captured with `test.use({ htmlMoments })`: `"fails"` (the
failing check, the default), `"checks"` (every check and the failure), `"all"` (every step, hint
and check) or `false` (only `proof.snapshot`). What you [mask](#what-a-player-carries)
is blank here too, and password fields always are.

Saving a page never touches the app: it sends no request, opens no link and does not scroll. It
takes what the page shows, from what the browser has already loaded. What isn't on screen is left
out: hidden blocks and fields, unchosen options, closed `<details>`, scripts, comments, link
addresses. (What you would see by scrolling is kept.) Something shown that the browser can't give
back is named in the player, never asked for again.

Each capture is one file that opens without the app, and a still: its links and forms do nothing,
it runs no script and contacts no server. Styles, images and fonts are inlined; typed values, ticked boxes and open `<details>` are
written into the markup; open shadow roots become declarative shadow DOM. Every iframe,
cross-origin ones too, is captured the same way into a sandboxed `srcdoc`. What HTML can't hold
is photographed where it sits and placed as an image with a dashed outline: a WebGL canvas, a
video, an `<embed>` or `<object>`, or a frame that can't be read, if it is in the window. A capture takes about 0.1 s on
a small page; the proof's hold covers it.

In the player, a mark with a capture says so in its tooltip, and its check has an
HTML tag. Stop on that moment (click the mark, or ← and →) and the capture replaces the video
frame (only while stopped on the mark: not while the video plays, nor a few frames after it), scaled to fit. "Show the video" shows the frame again, "Open"
opens the capture in its own tab, and a setting turns it off. Hover and focus
states, animations mid-way and closed shadow roots are not kept: the element that had focus gets
a blue outline instead, and animations show their resting state.

## Scenarios and variations of one proof

When one claim has several versions (pay by card, with PayPal, with a declined card), write it
once with `variations()`. Each entry of the table becomes its own test with its own video, and the
body gets the entry as `variant`:

```ts
import { expect, variations } from "proof-recipe";

variations("a member pays for the Pro plan", {
  card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card", number: "4242 4242 4242 4242" },
  paypal: { title: "Pay With PayPal", description: "The member pays through PayPal. The plan turns to Pro.", method: "paypal" },
  declined: { description: "The member pays with a card the bank declines. A clear refusal shows and the plan stays Free.", method: "card", number: "4000 0000 0000 0002", ends: "declined" },
}, async ({ actors, proof, variant }) => {
  const member = await actors.open("member");
  await proof.step("Choose Pro");
  // …
  await proof.step(`Pay with ${variant.method}`);
  // …
});
```

- The tests are titled `<claim> › <name>`, so `--grep paypal` runs one. `name` is the table key
  (a slug); the player and `summary.md` show it as a Title Case heading (`caller-is-not-allowed`
  becomes "Caller Is Not Allowed"), or the entry's own `title` when it has one.
- Write the description for a person who has not seen the code. Each entry's `description` says,
  in plain short sentences, the setup, what is done and what is expected. The fourth argument,
  `{ description: "…" }`, says what the whole claim is about. Both show on the overview card. A
  variation without a description gets one made from its steps.
- `run.json` gives each one a `scenario`: its `group` (the claim), `name`, optional
  `title`, `description`, `groupDescription`, `params` (the entry's other simple fields as text) and `forksAt`, the first
  step (from 0) whose text differs between the variations. Word shared steps the same in every
  variation so the fork lands where it really is.
- The player shows the claim as one proof, with a tab per variation and its result, and **Compare all**: one
  column per variation, the same step at the same height in each, with its picture and its checks. The
  steps they share are folded into one line. Click a step or a check there to see it.
  `summary.md` puts the variations under their claim: `2 of 3 variations proved, forking at step 3`,
  and each line names the title and the description.
- An unhappy variation proves what the person sees ("A clear decline shows"), so it is still
  "proved" when the app behaves.
- Prefer your own loop? `test.use({ scenario: { group, groupDescription, name, title, description, params } })` in a
  `test.describe` groups tests the same way.

## Writing a good proof

- Happy path only unless asked. One user goal per file; the test title is the claim. Versions of
  the same goal (another payment method, an expected refusal) are `variations()` of it.
- A step is what a person does ("Pay with the test card"); a check is what they see ("The
  receipt is listed"). Put the exact account, order id or setting in a `hint`.
- Wait on what the person waits on: `expect(async () => { await page.reload(); … }).toPass(…)`
  for work that lands later (webhooks, jobs), with a hint saying why.
- Several people in one flow: open each actor; the shown one is the video, the rest are clips.
- Payment providers: use their test mode and test cards on a non-production deployment.
- Native-only parts (push, camera, share sheet, in-app purchase) are stubbed or named in the
  proof with `proof.notCovered("…")`.

## Delivering the proof

Read "What this file carries" first. Then publish or attach `index.html`: it carries the recordings inside and plays from blob URLs, so it
works on any static host, in a PR or CI artifact, as an email attachment or opened from disk. The reply about it is written from `summary.md`, never from memory of the run.

## Gotchas

- **Chromium and ffmpeg.** Recording needs the ffmpeg build that matches your Playwright
  version. With a preinstalled browser set `PROOF_CHROMIUM` (its path) and, if needed,
  `PLAYWRIGHT_BROWSERS_PATH`.
- **`video` stays `off` in the config:** the tool films every page itself.
- **One worker.** Proofs run serially so holds and clocks are honest and shared test data doesn't
  race.
- **Requests to other sites** are not tagged (only `baseURL`'s origin, and what `stampAlso` lists).
- **Clock skew.** A server on another machine is placed in time by its `Date` header, which has whole
  seconds. Trace ids are exact, so prefer them.
- **Sessions on other origins.** An app served from another origin (e.g. a dev server) keeps its
  own token; give its requests a trace by pointing it at the same `baseURL`.

## Layout

| Path | What it is |
| --- | --- |
| `proof.config.ts` | Playwright config: projects per client, reporter, sign-in states |
| `src/proof.ts` | The `test` with `proof` (step, hint, check, snapshot, track, note) and `actors` fixtures: `variations()` |
| `src/narrator.ts` | What a flow says, and when: holds, steps, checks, the record of a proof |
| `src/reel.ts`, `src/film.ts`, `src/looks.ts`, `src/drawn.ts` | Film every page, hear which one each call is about, and wait for a first page to draw |
| `src/reel-view.ts` | Plays those recordings as one, in the player and the exported video |
| `src/parts.ts`, `src/gather.ts` | A proof's files while it is recorded, and into the run folder |
| `src/version.ts` | Which version of the app was proved |
| `src/reporter.ts` | Keeps the run folder, reads the lane, writes `index.html`, `summary.md`, `run.json` |
| `src/player.ts`, `src/page/` | The self-contained HTML player: the file, and the page inside it |
| `src/clock.ts`, `src/again.ts` | The time a viewer sees, with its holds, and the command that records a proof again |
| `src/clicks.ts` | Hears where a proof clicks and types, without touching the page |
| `src/export.ts`, `src/webm.ts` | The video export: export layout, frame stepping, WebCodecs, WebM muxer |
| `src/capture.ts`, `src/loaded.ts`, `src/crop.ts` | The page as one HTML file, from what the browser already loaded, with photos for what HTML can't hold |
| `src/masking.ts`, `src/hidden.ts`, `src/address.ts` | Hide what is masked on the page and in every text, and what an address carries |
| `src/session.ts`, `src/search.ts`, `src/contents.ts`, `src/sealed.ts` | Know the run's own secrets, search everything written for them, and say what a player carries |
| `src/sign-in.ts` | Signs people in, and keeps that per address and account |
| `src/pictures.ts`, `src/older.ts` | Pictures small enough to travel inside the page, and players made by earlier versions |
| `src/tag.ts` | Tags the app's requests for the server lane, without routing them |
| `src/watch.ts`, `src/assertion.ts`, `src/spoken.ts` | See what a check tested, decide whether it held, and catch a forgotten `await` |
| `src/result.ts`, `src/why.ts`, `src/tests.ts`, `src/problems.ts` | What a proof comes to, why in one sentence, which tests are proofs, and what the app did wrong meanwhile |
| `src/place.ts` | Puts server rows under steps, or leaves them out; server clock offset |
| `src/update.ts` | Puts chosen proofs into a player that is already there |
| `src/diagram.ts` | Each flow's sequence diagram and page map: data, Mermaid and SVG |
| `src/scenarios.ts` | Groups the variations of a claim and finds where they fork |
| `src/summary.ts`, `src/folder.ts`, `src/hold.ts`, `src/types.ts` | Run data and helpers |
| `src/cli.ts`, `src/cli/` | The `proof-recipe` command: `init`, `prove`, `update`, `export`, `search` |
| `src/mistake.ts`, `src/settings.ts`, `src/named.ts` | What is typed or set wrong, said in one sentence, and which proof a name means |
| `scripts/prove.ts` | `proof-recipe prove` in this repo, with an app for the self-test |
| `scripts/check-player.ts`, `scripts/check-features.ts`, `scripts/planted.ts` | Use the self-test's player as a reader does, and check that those checks catch ten planted faults |
| `scripts/stage.ts`, `scripts/try-package.ts` | What is published, and one proof made with it in an empty folder |
| `flows/` | `people.ts` (who signs in, and how), `web` (your flows), `selftest` (Harbor, a small app it starts itself: no app of yours needed) |
| `examples/` | Trail sources (HTTP, stand-in), a server-side sketch, and `selftest/`: the self-test's player, committed |
| `skills/` | Claude Code skill that installs and integrates proof-recipe into an existing project |
| `tests/` | Vitest unit tests (including that the skill's commands and paths exist), and `tests/browser/`: what only a real browser can show |

## Contributing

```sh
npm install
npm run typecheck
npm test                 # unit tests (vitest)
npm run test:browser     # the recorder against small local sites, in a real browser
npm run selftest         # end to end, no app needed; then its player is used in a browser
npm run planted          # breaks the player in ten ways, and checks that each is noticed
npm run example          # refresh examples/selftest/ (commit what it changes)
```

Every new feature or changed behaviour also extends the self-test (`flows/selftest/`), so
`npm run selftest` exercises it; a feature with no self-test coverage is not done. The self-test
is written as a believable project, not a feature checklist: `harbor.ts` is the app under test
(a real local server, started fresh by each flow, with fixed people and words so reruns match),
and each flow is a scenario about it. Extend a scenario, or add one, in Harbor's terms:

| Flow | Scenario | Covers |
| --- | --- | --- |
| `01-sign-in` | A member gets a wrong password, then signs in through two redirects | Held steps, hints, check severities, `track` (read and write), `note`, `snapshot` (WebGL canvas, iframe), page map redirects, server lane |
| `02-name-update` | Three variations of changing a display name, one refused by the server | `variations()` with descriptions, the fork, tabs and compare view, the explanation card |
| `03-profile-page-kept` | The profile page is kept as HTML at each check | `htmlMoments`, `mask`, fields, details, frames, shadow roots |
| `04-crew-sees-the-new-name` | A member renames herself, then an admin finds the new name | Two actors, steps named for who acts, in-app route change, a failed `track` that does not fail the proof |
| `05-on-a-phone` | The same change on a phone | Phone viewport and recording, tap |
| `06-not-yet` | A draft Harbor loses on reload, and dues it can't take yet | A known failure and a skipped proof with their reasons, a step with its work inside, a check of several assertions, `notCovered` |

`examples/selftest/` is the self-test's player, committed so people can see the result without
running anything. When you change the self-test, the recorder or the player (`flows/selftest/`,
`src/`, `proof.config.ts`, `scripts/check-player.ts`), run `npm run example` and commit what it
changes. A recording is never byte-identical, so it rewrites the player only when what the
self-test *proved* changed (compared by `fingerprint.json`); a rerun with nothing changed leaves
git clean. `npm test` fails if `inputs.json` shows the example is behind those sources. Every pull request is typechecked, tested, taken through the self-test and the planted faults, and its
package makes one proof in an empty folder. A push to `main` does the last of these again, and publishes to the
`release` branch, with a tag, when `package.json` has a new version.

## License

MIT. See [LICENSE](LICENSE).
