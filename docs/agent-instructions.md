<!-- Paste this into your AGENTS.md or CLAUDE.md. -->

## Proving that something works

When asked to prove, show or record that a flow works, use proof-recipe. It records the flow in a real browser and
makes one page to watch. Don't run it as part of a check or a commit hook.

**Run it**

1. Start the app. The proofs are in `proof/` (`npx proof-recipe init` makes it), and the address is in
   `proof/proof.config.ts`.
2. `npm run prove -- <flow>` records one flow, and `npx proof-recipe prove --help` lists the options. `--grep <text>`
   takes one proof of it, `--base-url <address>` proves the app somewhere else. Never prove against production with
   real people's data.
3. The exit code says what came of it: `0` proved, `1` a proof failed, `2` something is typed or set wrong, `3` a secret
   was found, `4` no browser (`npx playwright install chromium`), `5` the app doesn't answer.

**Write a flow** in `proof/flows/<name>.proof.ts`, one user goal per file:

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
  await proof.check("The header shows the new name", expect(member.getByRole("banner")).toContainText("Dana"));
});
```

- A step is what a person does. A check is what they see, and it has to test something: an `expect`, or a wait for
  something named. A click or a pause is refused, and so is a forgotten `await`.
- A check a viewer needs longer to read takes `{ pause: 3 }`: seconds, up to 10.
- Write titles, steps and descriptions for someone who has not seen the code: no ticket numbers, no short labels.
- `actors.open("member")` starts signed in when `signedIn` in the config has that person. Passwords come from the
  environment, never from a file. Open a second person for what someone else sees.
- Only the way it should work, unless asked. Several versions of one goal (another payment method, a refusal, a phone)
  are `variations("claim", { card: {…}, paypal: {…} }, async ({ actors, proof, variant }) => {…})`, each with a
  `description`.
- Say what the proof leaves out: `proof.notCovered("Paying by invoice")`.

**When a proof fails**, read the reason it prints. Fix the app when the app is wrong, and the flow when the flow is.
Never weaken a check to make it pass, and say so when you can't fix it.

**Hand it over**

- Give the person the player it names (`proof/out/<run>/index.html`), one file with everything inside, and reply from
  the `summary.md` beside it, never from memory of the run. Say which version was proved, as it stands there. When that
  is "not known", pass `--commit` next time.
- To show it as a claude.ai artifact, or anywhere that takes only one HTML file (a chat that previews attachments too):
  `npx proof-recipe artifact <run folder>` writes `artifact.html`, with the recordings inside it. Publish that file as
  the artifact, private, and give the link. Don't rewrite the player, cut anything out of it, or publish `index.html`
  from a run whose recordings are beside it. When it says the page is too large, take one proof with `--flow`.
- Read "What the file carries" first. If it says "Not safe to send", don't: hide what was found with `mask` in the
  config's `use`, and record again. Mask what a reader has no business seeing.
- `--title "Checkout with PayPal" --link <address of the change>` says at the top what the proofs are about.
- On a pull request: `npx proof-recipe pr --flow <flow>` makes a clip and a summary and sends nothing. Read them, and
  when you were asked to post, `npx proof-recipe post <number>`. If it says that GitHub took no clip, pass that on, with
  the file to drag in. Never use `--although-unsafe` unless the person said why it may be sent.
- For a change to how the app behaves, show both: record the flow before the change, and after it with `--before last`.
- When a player exists and one thing changed, record only that and put it in:
  `npm run prove -- <flow> --into <player folder>`. Say what was recorded again and what is from before.

Everything else: `node_modules/proof-recipe/docs/reference.md`.
