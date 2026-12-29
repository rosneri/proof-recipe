# Working on proof-recipe itself

```sh
npm install
npm run typecheck
npm test                 # unit tests (vitest)
npm run test:browser     # the recorder against small local sites, in a real browser
npm run selftest         # end to end, no app needed; then its player is used in a browser
npm run planted          # breaks the player in ten ways, and checks that each is noticed
npm run example          # refresh examples/selftest/ (commit what it changes)
npm run reference        # write the commands, options and variables into docs/reference.md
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
| `src/page/canvas-film.ts` | A recording drawn on a canvas, where a viewer refuses a page any video |
| `src/artifact.ts` | A player as one file with everything inside, for a claude.ai artifact |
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
| `src/about.ts` | A run's title and link |
| `src/outcome.ts`, `src/reporter-beside.ts` | How the reporter tells the command what came of a run, and the reporter for a run that was given `--reporter` |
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
| `scripts/stage.ts`, `scripts/try-package.ts` | What is published, and proofs made with it in two new repos |
| `scripts/reference.ts` | Writes the commands, options and variables into `docs/reference.md` |
| `flows/` | `people.ts` (who signs in, and how), `web` (your flows), `selftest` (Harbor, a small app it starts itself: no app of yours needed) |
| `examples/` | Trail sources (HTTP, stand-in), a server-side sketch, and `selftest/`: the self-test's player, committed |
| `skills/` | Claude Code skill that installs and integrates proof-recipe into an existing project |
| `tests/` | Vitest unit tests (including that the skill's commands and paths exist), and `tests/browser/`: what only a real browser can show |
