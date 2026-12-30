# Reference

Everything `proof-recipe` has, on one page. The [README](../README.md) is the way in, and
[run-format.md](run-format.md) describes the data of a run.

- [Commands](#commands): how they end, what a flow is called, where things go
- [The config](#the-config): settings, the reporter's options, variables
- [Writing a flow](#writing-a-flow): `proof`, checks and results, variations, people who sign in
- [Before you send a player](#before-you-send-a-player): masks and the search for secrets
- [Watching a proof](#watching-a-proof): keys, links, settings
- [Updating a player](#updating-a-player)
- [Before and after](#before-and-after)
- [A proof as a video](#a-proof-as-a-video)
- [On a pull request](#on-a-pull-request)
- [The page as HTML](#the-page-as-html)
- [The server lane](#the-server-lane)
- [Diagrams](#diagrams)
- [From code](#from-code)
- [How it works](#how-it-works), and [what to know when it doesn't](#what-to-know-when-it-doesnt)

## Commands

`npx proof-recipe <command>`, or `npm run prove -- <flow>` with the script that `init` adds. Every command has
`--help`, and `proof-recipe --version` says which one you have.

<!-- commands -->
### `proof-recipe init [<folder>] [options]`

Sets proofs up in your repo: a proof folder with a config and a first flow, and a prove script in package.json. It lists the changes first and touches nothing else.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--url <address>` | Where your app runs; guessed from package.json when left out |  |
| `--dry-run` | Only list the changes |  |
| `-y`, `--yes` | Don't ask before making them |  |

It asks before it changes anything, unless there is no terminal to ask in.

### `proof-recipe prove [<flow>…] [options]`

Records flows and writes the player. Without a flow, it records them all.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--against <name>` | Prove a deployment: its address is in PROOF_<NAME>_URL | `PROOF_AGAINST` |
| `--base-url <address>` | Prove the app at this address | `PROOF_BASE_URL` |
| `-g`, `--grep <pattern>` | Only the proofs whose title matches |  |
| `--project <name>` | Only this project of the config; can be given again |  |
| `--before <run>` | Show each proof beside its recording in this earlier run or player, to see what changed; last takes the newest run | `PROOF_BEFORE` |
| `--into <player>` | Also put the new proofs into this player | `PROOF_INTO` |
| `--title <text>` | What the run is about, shown first in the player | `PROOF_TITLE` |
| `--link <address>` | The change or ticket it belongs to | `PROOF_LINK` |
| `--theme <file>` | A CSS file with your own colours and fonts, for the player and its videos | `PROOF_THEME` |
| `--video` | Also export each proof as a video | `PROOF_VIDEO=1` |
| `--commit <version>` | The app's version, when it can't be found out | `PROOF_COMMIT` |
| `--app <folder>` | The app's folder, to read its version from | `PROOF_APP` |
| `--harmless <name>` | A secret that was found and is harmless, by the name it was given; can be given again | `PROOF_HARMLESS` |
| `--trail <module>` | The module that reads the server's rows | `PROOF_TRAIL` |
| `--out <folder>` | Where the run's folder goes; out/ beside the config when left out | `PROOF_OUT` |
| `-c`, `--config <file>` | The config, when there are several or it is somewhere else |  |

Playwright's own options work too: --headed, --debug, --ui, --list, --retries 2, --workers 4, --trace on…

A flow is named by its file: checkout, checkout.proof.ts, flows/web/checkout, or checkout.proof.ts:12 for the proof at a line.

### `proof-recipe update <player> [<run>] [options]`

Puts the proofs of a run into a player you have, or takes proofs out of it. The rest stays as it is.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--keep-before` | Keep the recordings that are replaced beside the new ones as before, to compare with |  |
| `--remove <proof>` | Take this proof out: its title, flow, variation or flow/variation; can be given again |  |

### `proof-recipe export [<player>] [options]`

Makes a video (MP4) of each proof of a player, with its story drawn on. Without a player, it takes the newest run.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--flow <name>` | Only this proof: its title, its flow, its variation, or a part of one |  |
| `--failed` | Only the proofs that are not proved |  |
| `--cut` | Only the seconds around each check, for a place that takes small files |  |
| `--max <MB>` | The most megabytes a video may take, such as 10 for GitHub: one that takes more is made less sharp |  |
| `--size <width>x<height>` | The size of the video; 1920x1080 when left out |  |
| `--fps <number>` | Pictures a second, 1 to 60; 25 when left out |  |
| `-c`, `--config <file>` | The config whose runs are meant, when there are several |  |
| `--no-layout` | The recording of the app alone: no card, steps, captions, timeline or stops |  |
| `--pause <seconds>` | How long the video stands on each check, up to 10; 1.5 when left out; a check with its own pause keeps it |  |
| `--minimal` | Only the recording and the caption of each check |  |
| `--no-panel` | Leave the steps at the side out |  |
| `--no-hold` | Don't stand still at checks and clicks |  |

### `proof-recipe artifact [<player>] [options]`

Makes one HTML file with everything inside, recordings too, to publish as a claude.ai artifact. Without a player, it takes the newest run.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--flow <name>` | Only this proof: its title, its flow, its variation, or a part of one |  |
| `--out <file>` | Where the page goes; artifact.html in the player's folder when left out |  |
| `-c`, `--config <file>` | The config whose runs are meant, when there are several |  |

### `proof-recipe pr [<player>] [options]`

Makes what a pull request needs: a clip of the proofs and a short summary. Nothing is sent. Without a player, it takes the newest run.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--flow <name>` | Only this proof: its title, its flow, its variation, or a part of one; can be given again |  |
| `--player-at <address>` | Where the full player can be opened, when you have put it somewhere |  |
| `--clips <number>` | How many proofs get a clip, those that failed first; 3 when left out |  |
| `-c`, `--config <file>` | The config whose runs are meant, when there are several |  |
| `--although-unsafe <why>` | Go on with a player that is not safe to send, and say in words why that is all right. The comment says it too |  |

It writes comment.md and the clips to pull-request/ in the run's folder. Read it, change it if you like, and post it

with: proof-recipe post <pull request>

### `proof-recipe post [<pull request>] [<player>]`

Posts what `pr` made on a pull request, as a comment with the clips in it. It needs GitHub's own command, gh. Without a pull request, it takes the open one of this branch.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `-c`, `--config <file>` | The config whose runs are meant, when there are several |  |

### `proof-recipe search <player>`

Says what a player carries: who was signed in, what was masked, and whether something looks like a secret.

### `proof-recipe runs`

Lists the runs on this machine, the newest first, with what each came to.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `-c`, `--config <file>` | The config whose runs are meant, when there are several |  |

### `proof-recipe clean [<run>…] [options]`

Removes old runs, or those you name. It first shows what would go, and removes it only with --yes. Without a choice it keeps the newest 10. What updates of a run put aside goes with it.

| Option | What it does | Or the variable |
| --- | --- | --- |
| `--keep <number>` | Keep this many of the newest runs |  |
| `--older-than <days>` | Only runs from more than this many days ago |  |
| `--yes` | Remove them. They can't be brought back |  |
| `-c`, `--config <file>` | The config whose runs are meant, when there are several |  |
<!-- end of commands -->
### How a command ends

<!-- endings -->
| It ends with | When |
| --- | --- |
| `0` | everything asked for was done, and every proof held |
| `1` | a proof failed or did not run |
| `2` | something is typed or set wrong; nothing was recorded |
| `3` | a secret was found: don't send the player |
| `4` | there is no browser to record with |
| `5` | the app doesn't answer |
| `130` | it was stopped with Ctrl+C |
<!-- end of endings -->
When more than one is true, the higher number wins. Ctrl+C ends a run in good order: what was recorded is kept.

### What a flow is called

A flow is a file that ends in `.proof.ts`, and its name is what comes before that. Two files of one name are told
apart by their folder: `web/pay` and `admin/pay`. A name that doesn't exist stops the command, with the closest one.

Without `--project`, a flow runs in every project of the config that it is in, and each makes a proof of its own.

### Which address

`--base-url`, or else the address in `PROOF_<NAME>_URL` for `--against <name>` (`--against staging` reads
`PROOF_STAGING_URL`), or else `PROOF_BASE_URL`, or else the one in the config. The config has to read
`PROOF_BASE_URL`, as the one from `init` does; if it doesn't, the command says so and records nothing. Before it
records, the command asks the app for its page once. When the config starts the app itself (Playwright's
`webServer`), it doesn't.

### Where things go

Everything a run makes is beside the config, wherever you start it: `out/` (one folder a run), `.auth/` (kept
sign-ins) and `test-results/` (Playwright's own). `init` keeps them out of git.

```
out/2026-01-03-0905-staging-checkout/
  index.html     the player: one file with the recordings, pictures, saved pages, timeline and lane inside
  summary.md     the result first, then what is not proved and why, then every proof with what held; diagrams as Mermaid
  run.json       the run's data, for tools: docs/run-format.md describes it
  shots/         a picture of the page at each step, hint and check
  snaps/         the page as HTML at chosen moments (the failing check, when nothing else is asked)
  videos/        with --video, or from `proof-recipe export`
```

When a run has more than 150 MB of recordings they stay beside `index.html`, and the run says so: share the whole
folder then. While a run is going, `index.html` is there with the proofs that have ended, marked as not finished.
If the run is killed, that is what you keep.

A run's folder is named after when it began, where it ran, and its title, its one flow, or how many flows it has. `proof-recipe runs`
lists them with what each came to, and `proof-recipe clean` removes old ones: first it shows what would go, and with `--yes` it goes.
It takes only runs, by name or by path, and never one that is still going. If your config works out the reporter's `out` instead of
having it as plain text, set `PROOF_OUT` for these commands.

## The config

`proof.config.ts` is a Playwright config, and everything Playwright has works in it. What the tool adds to `use`,
and to `test.use({ … })` in a flow:

| Setting | What it does |
| --- | --- |
| `signedIn` | Who starts signed in, and how: see [people who sign in](#people-who-sign-in) |
| `mask` | What nobody may see: see [before you send a player](#before-you-send-a-player). `htmlMask` is its old name |
| `safeParams` | Parameters whose values may be shown in addresses: `["id"]`. All others are left out |
| `shown` | Whose recording comes first. Default: the first person opened |
| `recordingSize` | The size of the recordings, `{ width, height }`. Default: the window's own |
| `videoFrom` | `"loaded"` (the default) begins the recording once the first page has loaded; `"opened"` before that, for a proof about the load |
| `htmlMoments` | Which moments are kept as HTML: `"fails"` (the default), `"checks"`, `"all"` or `false` |
| `stampTraces` | Tag the app's requests for the server lane. Default: when there is a trail to read |
| `stampAlso` | Other addresses to tag, such as an API on its own host |

Leave Playwright's own `video` off: the tool films every page itself. One worker keeps shared test data from racing.

### The reporter's options

`reporter: [["list"], ["proof-recipe/reporter", { against: "staging" }]]`. What the command is given wins over
these, and these win over the variables.

| Option | What it does |
| --- | --- |
| `title`, `link` | What the run is about, and the change or ticket it belongs to |
| `out` | The folder runs go into. Default: `out` beside the config |
| `against` | The name of where it runs. Default: the app's host, or `local` for this machine |
| `trail` | A module that exports `readTrail`, or the function itself: see [the server lane](#the-server-lane) |
| `inline` | `false` keeps the recordings beside the page |
| `theme` | A CSS file with your own colours and fonts, for the player and its videos |
| `video` | `true` also exports each proof as a video |
| `commit`, `app` | The app's version, or its folder on this machine to read it from |
| `harmless` | Secrets that were found and are harmless, by the names the search gave them |
| `into` | A player to put the new proofs into |
| `before` | An earlier run or player to compare each proof with, or `"last"` |

### Variables

<!-- variables -->
| Variable | What it does |
| --- | --- |
| `PROOF_BASE_URL` | The address of the app. Your `proof.config.ts` reads it. |
| `PROOF_TITLE` | What the run is about, shown first in the player. |
| `PROOF_LINK` | The address of the change or ticket it belongs to. |
| `PROOF_AGAINST` | The name of where it runs, shown in the player: `staging`. |
| `PROOF_OUT` | The folder runs go into. Default: `out/` beside the config. |
| `PROOF_TRAIL` | The module that reads the server's rows. |
| `PROOF_COMMIT` | The version of the app, when the tool can't find it out. |
| `PROOF_APP` | The app's folder on this machine, to read its version from. |
| `PROOF_HARMLESS` | Secrets found that are harmless, by the names the search gives them, one a line. |
| `PROOF_BEFORE` | An earlier run or player to compare each proof with, or `last` for the newest run. |
| `PROOF_INTO` | A player to put the new proofs into. |
| `PROOF_INLINE` | `0` keeps the recordings beside the page instead of inside it. |
| `PROOF_THEME` | A CSS file with your own colours and fonts, for the player and its videos. |
| `PROOF_VIDEO` | `1` also exports each proof as a video. |
| `PROOF_CHROMIUM` | The browser to record with, instead of the one Playwright installed. |
| `PROOF_MIN_HOLD` | How long a proof stands still at a check while it records, in milliseconds. Default: 0. |
| `PROOF_TAIL_HOLD` | How long the recording goes on after the last thing, in milliseconds. Default: 200. |
<!-- end of variables -->
Your own names are free (`PROOF_MEMBER_EMAIL`). One that is almost one of these is mentioned when a run starts.

## Writing a flow

```ts
import { expect, test } from "proof-recipe";

test("a member changes their display name", {
  annotation: { type: "description", description: "A member saves a new name and sees it in the header." },
}, async ({ actors, proof }) => {
  const member = await actors.open("member");

  await proof.step("Change the display name");
  await member.goto("/settings/profile");
  await member.getByLabel("Display name").fill("Dana");
  await member.getByRole("button", { name: "Save" }).click();
  await proof.check("It is saved", expect(member.getByText("Saved")).toBeVisible());
});
```

| What you write | What it does |
| --- | --- |
| `actors.open("member")` | Opens a browser for this person, signed in when `signedIn` has them, and gives back a Playwright `Page` |
| `proof.step("…")` | What a person does next. `proof.step("…", () => work())` holds the work and gives back what it gives. `{ actor: "admin" }` names who acts |
| `proof.check("…", expect(…))` | What they see. `{ severity: "critical" }` (or `"major"`, `"minor"`) says how much it matters |
| `proof.hint("…")` | A detail for the reader: the exact account, order or setting |
| `proof.snapshot("…")` | Keeps the page as HTML at this moment |
| `proof.track("…", () => work())`, `proof.note("…")` | A row on the timeline from the test: see [rows from the test](#rows-from-the-test) |
| `proof.notCovered("…")` | Says what the proof doesn't show, next to its result |

Playwright's own `page` works too, as one person's.

### A good proof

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

### Checks and results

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
you use `proof-recipe prove` or Playwright itself. Tests that don't use `proof` aren't counted; if any
failed, one line says so.

A failure is marked where it happened, a missing button or a thrown error too. A click or a wait
that can't be done gives up after 10 seconds instead of using up the whole test; your own
`actionTimeout`, or a `timeout` on the call, wins. Page errors, console errors and failed requests
of the app are listed beside the result.

Say what a proof leaves out with `proof.notCovered("Paying by invoice")`: it is listed next to the
result, so nobody reads more into it.

### Variations of one claim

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

**What a normal test takes, an entry takes too**: `use`, `tag`, `annotation`, `skip`, `fixme`, `fail`, `slow` and
`only`. So one claim runs at two screen sizes, and is recorded at each:

```ts
import { devices } from "@playwright/test";

variations("the menu opens", {
  desktop: { use: { viewport: { width: 1280, height: 720 } } },
  phone: { use: devices["Pixel 7"], tag: "@phone" },
  tablet: { use: devices["iPad Mini"], skip: "Not designed yet" },
}, async ({ actors, proof }) => { /* … */ });
```

The fourth argument takes the same for the whole claim, and `variations.only` and `variations.skip` work as
Playwright's do.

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

### People who sign in

`signedIn` in the config says how each person signs in:

```ts
signedIn: {
  member: {
    account: process.env.PROOF_MEMBER_EMAIL,
    async signIn(page) { await page.goto("/sign-in"); /* … */ await page.waitForURL("**/home"); },
  },
}
```

`actors.open("member")` then starts signed in. Signing in happens on a page that isn't filmed, and what it
leaves in the browser is kept in `.auth/`, beside the config, for an hour (`freshFor`), per address and account, so another
deployment or another account never gets the wrong one. When the app sends a person to its sign-in page
anyway, the tool signs in once more. Each act of a sign-in may take 10 seconds, loading a page 20, and one that fails is given as the
reason, with the page it was left on. `.auth/` is readable only by you and has its own `.gitignore`. A path to a
storage state you saved yourself works too; the proof stops with the reason when it is for another
address or has run out. The path is read from where you run the command, or else from the config's folder.

An app that forgets its sessions when it restarts makes a kept sign-in useless without saying so. A proof that fails with
one says how old it was, and the next run signs in anew.

### Rows from the test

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

## Before you send a player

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
`proof-recipe prove <flow> --harmless 'cookie "theme"'` (or `PROOF_HARMLESS`). The player then says that you did.
That word is about the proofs of that run only.
To look at a player you already have: `proof-recipe search path/to/player`.

Passwords and keys in the environment (`MEMBER_PASSWORD`, `API_KEY`) are searched for too, also when a kept
sign-in was used and nobody typed them. When none of them is the one it was made with, the player says whose
password it could not search for.
A run that was cut off says that it was not searched.

A page that shows one of them at a step or a check is told too, because the recording has it. What a recording shows
in between can't be searched, only masked. Playwright's own output (its reports, traces, `test-results/` and
what it prints of a failed check) isn't touched by any of this: don't send those, and mind who can read the log of a build.

## Watching a proof

The player opens on one proof: the one that failed, when there is one. Its first screen says what came of
it and why, the claim, the app's version, where and when, and has one Play button over a picture of the
app. **All proofs** (or L) lists every proof with its result, what is not proved first. One proof is on the
page at a time: ↑ and ↓ go to the one before and after. The browser's tab says the result too.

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
| ↑ ↓ | Previous or next proof |
| [ ] | Previous or next variation |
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

## Updating a player

After a change that touches one thing, record only that and put it into the player you already have:

```sh
proof-recipe prove checkout --grep paypal --into path/to/player     # record and update in one go
proof-recipe update path/to/player proof/out/2026-01-03-0905-local-checkout    # or update from a run you already have
proof-recipe update path/to/player --remove "refund"                # take a proof out
```

`path/to/player` is the folder with its `index.html` (or the file itself); a wrong path stops the command
before anything is recorded. A proof the player already has (the same test: project, file and full
title) is replaced where it stands when the new recording is newer, a new one is added at the end, and
every other proof keeps its recording. The player's headline is then about the proofs just recorded. It
counts the ones it kept apart, and each of those says when it was recorded and of which version. After you
rename a test the player has both: they say that one may be the other, and `--remove` takes the old one out. `summary.md` and `run.json` are rewritten to match; paragraphs you added above the
line that says so in `summary.md` are kept. The new files are all in place before the page changes, and what it no longer shows is moved to
`<player>.replaced/`, not deleted. A proof that was skipped or never started this time keeps its earlier recording,
and says so; one that ran and failed replaces the old proof. An update that fails fails the command.
`--remove` takes a proof's title, flow, variation or `flow/variation`, or a claim for all its variations.

A player made before 1.0.0 is marked "Made before honest results": its green didn't have to mean what it
means now, so its proofs are counted apart until you record them again. Updating it also cleans its
saved pages. The player as it was is kept in `<player>.replaced/` beside it, which has its own
`.gitignore`; delete it when you don't need it.

## Before and after

To show what a change did, record the flow on the version before, and then on the one with the change:

```sh
npx proof-recipe prove checkout                   # with the app as it was
npx proof-recipe prove checkout --before last     # with the change: each proof stands beside its earlier recording
```

The player then says "Failed before, proved now", and each proof has **Before**, **Now** and **Compare**: the two recordings side
by side, the same step at the same height, with a word at each check that is new, gone, or came out another way. When one of the two broke off, what stands after that may never have been
reached, and then it says that instead.
What is before is there to look at. It doesn't count in the result, and each side says which version it is of.
The terminal and `summary.md` say the same: `holds now: The header has the new name`.

`--before last` takes the newest run that finished. `--before` also takes any earlier run's folder or player, also one someone sent you. A proof is found there by its project, file and full title,
so a test that was renamed has nothing to compare with, and the command says so. In a player you update,
`proof-recipe update path/to/player <run> --keep-before` keeps what is replaced as "before". Updates after that go on
comparing with the same recording, until you say `--keep-before` again.

The earlier recording comes as it was. If you have set a mask since, what it hides may show there: `prove --before` looks for the hidden values in its texts
and calls the player not safe to send when it finds one, and every player with such a recording says that it is as it was made.

## A proof as a video

For a place that takes a video but not a page (a pull request, Slack, a ticket, a slide), export each
proof as one `.mp4` with its story drawn on: the recording, the latest check (or failure) captioned under it,
a side panel with the steps (done ✓, current, failed ✕), the failure's message and what the
server did in the current step, and a timeline with every mark along the bottom. It opens on a card
with the claim, the result and the version, for 3 to 8 seconds. After that it tells what the player
tells: real speed, standing still at each click, and on each check long enough to read it, following whoever acts.

```sh
proof-recipe prove checkout --video                 # as part of the run
proof-recipe export                                 # or afterwards, from the newest run
proof-recipe export path/to/player --failed         # only what is not proved
proof-recipe export "Downloads/From Dana.html"      # from a player someone sent you, whatever its name
proof-recipe export --max 10                        # for GitHub, which takes 10 MB on a free plan
proof-recipe export --cut                           # only the seconds around each check
```

The videos go to `videos/` in the run's folder, or beside a player that came alone, in a folder named after it.
A quiet minute takes 1 to 3 MB at 1920x1080, and a minute in which the whole page keeps moving about 8 MB. With `--max`, a
video that takes more is made again at 1280x720 with fewer bits, which stays readable. With `--cut` the video is `<name>.cut.mp4`, and
its card says that it is cut. If a video can't be made to take as little as `--max` says, the command says so and ends with 2. The video is there all the same.
A video shows what its recording shows, so for a player that is not safe to send, `export` says that too and ends with 3.

It needs no ffmpeg. Chromium opens a page with the proof's story, decodes the recording and draws each
frame over it, and encodes H.264, which GitHub, Safari, QuickTime, PowerPoint, Chrome, Firefox and Slack
play. A two-minute proof takes under a minute. Some builds of Chromium can't make H.264. The video is then a
`.webm`, and the command says so. Chrome can: `PROOF_CHROMIUM=/path/to/chrome`.

## As a claude.ai artifact

```sh
proof-recipe artifact                                   # from the newest run
proof-recipe artifact path/to/player --flow checkout    # one proof of a player
```

It writes `artifact.html` in the player's folder: one file with the recordings, pictures and saved pages inside it
(base64), so nothing has to be beside it. That is the file to publish as an artifact, or to hand to anything that takes a
single HTML file, such as a chat that previews it. Where such a viewer refuses a page any video, the player draws the
recording itself. It takes what `index.html` left beside it (a run with
`PROOF_INLINE=0`, or with more than 150 MB of recordings). An artifact takes 16 MB: a larger page is not made, and
`--flow` takes fewer proofs. Nothing is made either of a run that is not safe to send, and `artifact` ends with 3.

## On a pull request

```sh
npx proof-recipe pr --flow checkout     # makes the clips and comment.md in the run's folder, and sends nothing
npx proof-recipe post 812               # posts them on pull request 812; without a number, on the one of this branch
```

`pr` says what the player carries, then makes a clip of up to three proofs (first those that failed, then those that came out another way than before; `--clips`
changes the number), each under 10 MB, if need be with only the seconds around each check, and `pull-request/comment.md`: the result, each check, what isn't covered, the app's address and version, and where the full player
is. If the run was cut off, or something failed that isn't in the comment, it says that at the top. The folder must be empty or its own. A `comment.md` or a clip that you changed is kept when you run `pr` again. It refuses a player that is not safe to send, and one about which nobody knows that: a run that was cut off, or proofs made before 1.0.0. When someone
has looked and it may be sent, `--although-unsafe "<why>"` goes on, and the comment says why.

`post` needs GitHub's own command, [`gh`](https://cli.github.com), signed in as someone who may push to the repo. From gh 2.99 on, it attaches
the clips, and GitHub shows each as a player in the comment. Where GitHub takes no clip (an older gh, or a token that
may not upload, such as the one a workflow gets), it posts a picture or the summary alone, and says which file to drag into the comment.

**The full player from a workflow.** Keep the run's folder, and make the comment in the same job. It then links to the
workflow run, where the files are:

```yaml
permissions:
  contents: read
  pull-requests: write
steps:
  # … check out, install, start the app
  - run: npx proof-recipe prove checkout
  - uses: actions/upload-artifact@v4
    if: always()
    with: { name: proof, path: proof/out/*/index.html }
  - if: always() && github.event_name == 'pull_request'
    run: npx proof-recipe pr && npx proof-recipe post ${{ github.event.pull_request.number }}
    env: { GH_TOKEN: "${{ github.token }}" }
```

**The full player at a web address.** It is one file that needs no server, so any static host will do: copy
`index.html` to a folder of a site, such as GitHub Pages, Netlify, or a bucket. Anyone with the address sees everything the player carries, so read
"What the file carries" first, and prefer a place only your team can open. Then give the address: `npx proof-recipe pr --player-at https://…`.

## The page as HTML

A screenshot shows the page; an HTML capture lets you read it: select and search its text, see
the values in its fields, open it in a tab and inspect it. Ask for one at any moment:

```ts
await proof.snapshot("Cart before paying");
```

and choose which other moments are captured with `test.use({ htmlMoments })`: `"fails"` (the
failing check, the default), `"checks"` (every check and the failure), `"all"` (every step, hint
and check) or `false` (only `proof.snapshot`). What you [mask](#before-you-send-a-player)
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

## The server lane

With a trail, each step also lists what the server did in it. A trail is a module that exports
`readTrail({ baseUrl, traceIds, from, until })` and gives back rows with at least `at` and `name`. Name it with
`--trail`, `PROOF_TRAIL` or the reporter's `trail`.

- Try it with `examples/trail-fake.ts`, whose rows are made up: copy it beside your config, because Node
  doesn't run TypeScript inside `node_modules`. A module like that exports `standIn = true`, and
  the player says so.
- For real rows, make a read-only endpoint for your audit log that only staff can call (`examples/server-trail.ts`)
  and read it with `examples/trail-http.ts`. Or, with OpenTelemetry, Sentry or Datadog, ask for spans by trace id.
- With a trail, the app's own requests to `baseURL` carry a W3C `traceparent` header, a new trace for each step. The
  browser adds that one header itself: cross-site checks, redirects and the cache work as without the tool. An API on
  another address is tagged when `stampAlso` lists it and it accepts the header.
- Rows are placed by trace id, then by a row of the same request. One with another proof's trace is left out. One
  matched by nothing but its time is set apart as "may belong to another proof". An answer the flow gave itself
  (`route.fulfill`) is shown as such.

## Diagrams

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

## From code

- `capturePage(page, { mask })` keeps any Playwright page as one HTML file.
- `updateProofs(player, { from, remove })` is `proof-recipe update`.
- `exportRun(browser, folder, run, options)` and `exportFlow(browser, flow, recording, options)` from
  `proof-recipe/export` are `proof-recipe export`.
- The reporter is `proof-recipe/reporter`. To give it a trail from code, subclass it:
  `export default class extends ProofReporter { constructor() { super({ trail: readTrail }); } }`.
- Do your own fixtures open the browser contexts? Use the core: `const told = narrator(testInfo, { origin })`, hand
  each context to `told.watch(name, context, { shown, film: {} })` before its first page opens, give the test
  `told.proof`, then `const failure = await told.settle()` and `await told.hold()` before the contexts close, and
  `await told.finish(shownName)` after. Throw `failure` last if there is one. Without `film`, record yourself and attach
  each recording as `<name>.webm`.

## How it works

- **Recording doesn't wait for a reader.** The flow runs at full speed, and the player stands still where
  there is something to read. The tool's own time is about a second for an ordinary proof.
- **Every page is filmed.** `actors.open("member")` opens its own browser context with everything your
  config's `use` says and that person's [sign-in](#people-who-sign-in). Each of its pages and windows has
  its own recording, and so has Playwright's own `page`. The video begins with the first actor
  opened (or `test.use({ shown })`) and then switches to whoever acts. A check shows the page it
  looked at, and the picture of the other one when it looked at two; a check that compares only
  values shows the page used last, and says so. In the player you can stay on one person's page.
- **The evidence is of its moment.** A check's time and picture are taken when it holds, and the time
  to read it comes after. Both are within a tenth of a second of that moment (measured on pages that
  show a clock; a window that is still opening can take a quarter of a second).
- **The video starts on a drawn page.** An actor's recording starts after their first
  `goto` has loaded and drawn, so signing in and the first load are not in it. A first load that
  fails is recorded and the proof fails as before. A load of 5 s or more is named on the opening
  card. Every event is stamped in seconds from that start; what was said before it sits at 0 and says so. For a proof about the load itself, set
  `test.use({ videoFrom: "opened" })`. This needs Playwright 1.59 or later.
- **A custom reporter assembles the run.** Workers write straight into the run's own folder, so two
  runs at once don't mix. At the end the reporter reads the server lane if there is one, puts the
  recordings inside the page, and writes the player, `summary.md` and `run.json`.
- **The version is the app's, not this folder's.** Say it with `--commit`, or say where the app's folder is with
  `--app`. Otherwise, for an app on this machine, it is the commit of the folder the app runs in, with a note when that
  had uncommitted changes, or when the app was started before that commit was there. When none of these works the
  player says "not known".

## What to know when it doesn't

- **There is no browser.** `npx playwright install chromium`, or set `PROOF_CHROMIUM` to one you have. Recording also
  needs the ffmpeg that comes with that Playwright version; `PLAYWRIGHT_BROWSERS_PATH` says where both are.
- **It lands on the sign-in page.** The person isn't in `signedIn`, or their `signIn` ends before the app has signed
  them in: end it with a wait for the page they land on. Deleting `.auth/` starts afresh.
- **"This check tests nothing."** It was given a click, a pause or a bare element. The message shows what to write.
- **Server rows stand under the wrong step.** They were matched by time. A server on another machine is placed by its
  `Date` header, which has whole seconds. Trace ids are exact.
- **Where it runs.** Node 22 or later and Playwright 1.59 or later. It is made on Linux; macOS and Windows have not
  been tried by hand yet.
