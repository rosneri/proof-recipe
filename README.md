# Proof recipe

**Ask "prove it" and get a page you can watch.** Proof recipe runs a user flow in a real browser and makes one
HTML file of it: the recording beside the steps, what was checked, and, when something is wrong, the moment it went
wrong and why. It all stays on your machine.

[![A proof in the player: the recording, its steps and checks, and the timeline](docs/player.png)](https://raw.githack.com/rosneri/proof-recipe/main/examples/selftest/index.html)

**[Watch a live example](https://raw.githack.com/rosneri/proof-recipe/main/examples/selftest/index.html)**, or download
[the same file](examples/selftest/index.html) and open it from your disk. It proves Harbor, a small app this repo
ships with.

Works with any web app, and any mobile app that has a web build (Expo web, Flutter web).

## Start

You need Node 22 or later, and an app that runs somewhere. In your repo:

```sh
npm install -D github:rosneri/proof-recipe @playwright/test
npx playwright install chromium
npx proof-recipe init
```

`init` makes a `proof/` folder with a config and a first flow, and adds a `prove` script to `package.json`. It lists
the changes first and touches nothing else. Start your app, and:

```sh
npm run prove
```

It ends with the address of the player: open that `index.html` in a browser.

With pnpm, yarn or bun, add `github:rosneri/proof-recipe#release` instead, which is built already. No app at hand?
Clone this repo, then `npm install` and `npm run selftest`.

## Write your own

A proof is a Playwright test that tells its story. Put it in `proof/flows/change-name.proof.ts`:

```ts
import { expect, test } from "proof-recipe";

test("a member changes their display name", async ({ actors, proof }) => {
  const member = await actors.open("member");

  await proof.step("Open the profile");
  await member.goto("/settings/profile");
  await proof.check("The form shows", expect(member.getByRole("heading", { name: "Profile" })).toBeVisible());

  await proof.step("Change the name");
  await member.getByLabel("Display name").fill("Dana");
  await member.getByRole("button", { name: "Save" }).click();
  await proof.check("It is saved", expect(member.getByText("Saved")).toBeVisible());
});
```

```sh
npm run prove -- change-name                                          # this flow
npm run prove -- change-name --base-url https://staging.example.com   # somewhere else
```

A step is what a person does, and a check is what they see. A check is green only when it tested something and all of
it held. To start signed in, say once in `proof.config.ts` how each person signs in: the file has an example.

## What you get

- **The result first.** The page opens on what came of it and why, over a real picture, with one Play button. What is
  not proved comes before what is.
- **The right page at the right moment.** Every person and window is filmed, and the video follows whoever acts. Each
  click is pointed at, and it stands still at each check long enough to read it.
- **One file to send.** The recordings are inside. A link opens it at a moment. It works on a phone, by keyboard and
  with a screen reader.
- **Safe to send.** `mask` hides a thing everywhere. Each player says what it carries, and is searched for the run's own
  passwords and tokens: when one is found, the command fails.
- **Versions side by side.** One claim with several variations: another payment method, a refusal, a phone.
- **What the server did**, under the step that caused it, when you point it at your audit log or traces.
- **Which version** of your app was proved, and how that is known.

## The commands

| Command | What it does |
| --- | --- |
| `proof-recipe init` | Sets proofs up in your repo |
| `proof-recipe prove [<flow>…]` | Records flows and writes the player. Playwright's own options work too |
| `proof-recipe update <player> [<run>]` | Puts new proofs into a player you have, or takes some out |
| `proof-recipe export [<player>]` | Makes a video of each proof |
| `proof-recipe pr [<player>]` | Makes a clip and a summary for a pull request, and `proof-recipe post <number>` posts them |
| `proof-recipe runs`, `proof-recipe clean` | Lists the runs on this machine, and removes old ones |
| `proof-recipe search <player>` | Says what a player carries |

Each has `--help`. They end with `0` when all is proved, `1` when a proof failed, `2` when something is typed or set
wrong, `3` when a secret was found, `4` without a browser, and `5` when the app doesn't answer.

## Theme

`--theme brand.css` (or `PROOF_THEME`, or the reporter's `theme`) adds your CSS after the player's own. The colours are
variables: `--bg --panel --row --ink --mute --line --edge --now --on-now --ok --bad --stage`. The player is dark, and
light where the viewer asks for light, so set both, as [harbor.css](flows/selftest/harbor.css) does. Videos are dark.

## Read on

- [Reference](docs/reference.md): every command, setting, option and variable, and how each part works.
- [For your coding agent](docs/agent-instructions.md): paste it into `AGENTS.md` or `CLAUDE.md`. The skill in
  `skills/install-proof-recipe/` sets proofs up in a project: copy it to `~/.claude/skills/`.
- [The run's data](docs/run-format.md), for other tools.
- [What changed](CHANGELOG.md), and [working on this repo](CONTRIBUTING.md).

MIT license.
