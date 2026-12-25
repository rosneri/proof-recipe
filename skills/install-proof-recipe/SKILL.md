---
name: install-proof-recipe
description: Install proof-recipe next to an existing web project and wire it up (config, sign-in, adapters, first proof). Use when asked to set up, add or integrate proof-recipe or "prove it" video proofs.
---

# Install and integrate proof-recipe into an existing project

proof-recipe turns a Playwright test into a watchable proof: the recording, the steps, the checks
(and optionally the server's work). This skill sets it up beside a project that already exists
and gets one real proof running. Ask before assuming anything you cannot read from the project.

## The rule that shapes everything

**Proof material never goes into the product repo.** No proof folder, config, flow, adapter, stub,
sign-in state or `out/` run is committed to it. Everything lives in a separate working folder
(by default `proof/` beside the work, for example the ticket's folder, and outside the product
repo's tracked files). If that folder would sit inside the product repo's working tree, keep it
untracked (`.git/info/exclude`, not `.gitignore`, which would be a committed change) and say so.
If the project has its own convention for where proofs live, follow it and tell the user.

## 1. Look before you install

Read, don't change:

- The app: framework, how to start it, its local address, its sign-in page, its roles.
- Whether it already uses Playwright (`@playwright/test` version, browsers path) and which
  package manager (lockfile).
- Where proofs should go (the user's folder, or ask once).
- Test accounts and a non-production deployment. Never prove against production with real
  people's data. Credentials come from the environment, never from files.
- Any existing instructions file (AGENTS.md, CLAUDE.md) in the working folder, not the product repo.

State your plan in a few lines (folder, deployment, roles, first flow) and continue unless the
user must choose.

## 2. Install into the proof folder

Pick one way:

- **As a package** (preferred when the proof folder has its own `package.json`):
  `npm add -D proof-recipe@github:rosneri/proof-recipe#release @playwright/test`
  (pnpm or yarn the same way). Then use `import { test, expect, variations } from "proof-recipe"`
  and add `proof-recipe/reporter` as the reporter.
- **As a clone** (when you also want the CLI, self-test and the example flows):
  `git clone https://github.com/rosneri/proof-recipe <proof folder>/proof-recipe`, then
  `npm install` inside it. Update later with `git pull --ff-only`.

Then, in the proof folder:

1. Reuse an installed browser if there is one: set `PROOF_CHROMIUM` (its path) and, if needed,
   `PLAYWRIGHT_BROWSERS_PATH`. Otherwise `npx playwright install chromium`. Recording needs the
   ffmpeg build matching the Playwright version.
2. Check the install works before touching the app: with a clone run `npm run selftest`
   (needs no app). With the package, run a one-step proof against a local page of your own.

## 3. Configure

Adapt the clone's files, or write the equivalents for the package:

- `proof.config.ts`: `baseURL` from `PROOF_BASE_URL`; projects per client (`web`, `web-phone`);
  `signedIn: people`; keep `video: "off"`, one worker, and the
  `./src/reporter.ts` (clone) or `proof-recipe/reporter` (package) reporter.
- `flows/people.ts`: how each role signs in on the app's sign-in page, with its credentials read from
  `PROOF_<ROLE>_EMAIL` and `PROOF_<ROLE>_PASSWORD`. Use role and label locators, and end when the app
  shows that it worked. The tool keeps the sign-in per address and account, and signs in again when it runs out.
- `mask` in the config's `use`: what no reader may see (keys, balances, other people's details).
- `scripts/prove.ts` `deployments`: `local` (reads `PROOF_BASE_URL` or `PORT`) and `staging`
  (reads `PROOF_STAGING_URL`). No secrets, no production.
- `.gitignore` in the proof folder: `node_modules/`, `out/`, `.auth/`, `test-results/`.

## 4. Adapters and stubs (only where needed)

Everything the product repo would otherwise have to change goes here, in the proof folder:

- **Server lane** (optional): set `PROOF_TRAIL` to a module exporting
  `readTrail({ baseUrl, traceIds, from, until })`. Start with `examples/trail-fake.ts` to see it
  work; real rows come from an HTTP endpoint (`examples/trail-http.ts`) or from the team's
  tracing tool queried by trace id (once `PROOF_TRAIL` is set, requests carry `traceparent`; list
  an API on another address with `test.use({ stampAlso: ["https://api.example.com"] })`). Do not add the
  endpoint to the product repo; if it is needed, describe it to the user as a separate change.
- **Test seams** for third parties (payments, email, push, camera): use the provider's test mode
  on a non-production deployment, or a stub in the proof folder. Parts that cannot be proved on
  web are named in the summary as not covered.
- `proof.track` and `proof.note` as a stand-in for what the lane can't see yet; remove them once
  the lane covers it.

## 5. The first proof

1. Ask for, or choose, one happy-path user goal. One claim per file in
   `flows/web/<name>.proof.ts`, based on `flows/web/member-updates-their-name.proof.ts`.
2. A step is what a person does; a check is what they see; put exact accounts, ids and settings
   in a `hint`. A check needs an `expect`, a wait for something named, or `true` from a helper;
   list what is stubbed or left out with `proof.notCovered("…")`. Prefer role and label locators. Give checks a `severity` where it matters.
3. Several versions of the same goal go in `variations()`: a plain-language `description` on each
   entry (setup, action, expected outcome, in short sentences), a `description` option for the
   claim, and a `title` on an entry only when its key (shown in Title Case) reads badly.
4. Start the app (or use staging), then run
   `npm run prove -- <name> --against local|staging` (clone) or Playwright with your config
   (package). It exits non-zero when a flow fails, never runs or checks nothing, after writing the player.
5. Open `out/<run>/index.html` and confirm the opening card says what the proof shows (give the
   test a `description` annotation), the video starts on a drawn page and plays, the steps line up, and a deliberately
   wrong check shows as failed. Fix the flow, not the tool, if it flakes.
6. Read what the file carries (printed at the end, and in the player). If it says "Not safe to send", mask what
   was found and record again. Then report from `out/<run>/summary.md`, never from memory of the run, and
   attach `index.html`.

To change a player that already exists, record only what changed with
`npm run prove -- <name> --into <player folder>` (package: set `PROOF_INTO`); the other proofs stay.

## 6. Hand over

- Paste `docs/agent-instructions.md` (clone) into the working folder's AGENTS.md or CLAUDE.md,
  so later sessions know how to prove a flow and not to run it in checks or commit hooks.
- Tell the user: where everything lives, the env vars to set, how to run a proof, how to update
  proof-recipe, and what you stubbed or left uncovered.
- Confirm that `git status` in the product repo shows no proof material.

## Checklist before you say done

- [ ] Nothing from the proof folder is tracked or staged in the product repo.
- [ ] No credentials in any file; `.auth/` and `out/` are ignored.
- [ ] Self-test or a local smoke proof passed after install.
- [ ] One real proof ran and its `index.html` and `summary.md` were opened.
- [ ] Anything stubbed or not covered is listed in the reply.

## If something goes wrong

- *Recording fails or videos are empty*: Playwright and ffmpeg versions don't match, or the
  browser is a different build. Set `PROOF_CHROMIUM`, or install the matching browser.
- *"does not answer"*: the app isn't up at the deployment's address.
- *Signed-in actors land on the sign-in page*: the role isn't in `signedIn`, or its `signIn` ends before the
  app has signed the person in: end it with a wait for the page they land on. Deleting `.auth/` starts afresh.
- *Playwright's own `page` isn't signed in*: use `actors.open("role")`.
- *"This check tests nothing"*: the check was given a click, a pause or a bare element. The message
  shows the forms that work.
- *Server rows land under the wrong step*: prefer trace ids over time placement.

Changing proof-recipe itself is a different job: every feature also extends `flows/selftest/`.
