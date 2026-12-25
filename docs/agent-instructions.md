# Paste into your AGENTS.md / CLAUDE.md

- **Prove a flow when asked** ("prove it", "show me it works", "record it"): run the flow's happy
  path with `npm run prove -- <flow…> [--project web|web-phone] [--against local|staging]`
  (specs in `flows/<project>/<flow>.proof.ts`; write one there first if the flow has none, using
  `proof.step`, `proof.hint` and `proof.check`). A check must test something: an `expect`, a wait
  for something named, or `true` from a helper; a click or a pause is refused. Say what you left out
  with `proof.notCovered("…")`. Give every test a one-sentence
  `{ annotation: { type: "description", description } }`: the player opens on a card with the title,
  that sentence and the checks. The video starts on the first drawn page; for a proof about the
  load itself, set `test.use({ videoFrom: "opened" })`. Publish or attach the player it prints
  (`out/<run>/index.html`, one portable file with everything inside), after reading what it carries: the run
  prints it. To point at one moment on a published player, link to it: `#<proof>@check-3`, as its C key
  copies it. When it says "Not safe to send", don't send it: mask what was found
  (`test.use({ mask: [...] })`) and record again. Mask what a reader has no business seeing,
  and reply from its `summary.md`, never from memory of the run. Say which version was proved, as it
  is written there; when that is "not known", pass `--commit` or `--app` next time. Happy path only unless asked.
  Never run it as part of a check or a commit hook. When asked for several versions of one flow
  (another payment method, a refusal), write them as `variations()` of one proof in that file,
  and write the descriptions in plain language for a person who has not seen the code: pass
  `{ description }` as the fourth argument (what the whole claim is about) and give each entry a
  `description` (the setup, what is done, and what is expected, in two or three short sentences) and,
  only if its key reads badly as a title, a `title`. Keys are shown in Title Case. Never write
  ticket ids or terse labels as titles or descriptions.

- **When only part of a proven flow changed** and a player already exists, don't record everything
  again or make a second player: `npm run prove -- <flow> [--grep <variation>] --into <player folder>`
  replaces or adds just those proofs in it. Say which were recorded again and which are from an
  earlier run: the player counts them apart.
- **Changing proof-recipe itself:** every new feature or changed behaviour also edits the
  self-test (`flows/selftest/`, run by `npm run selftest`) so it exercises that feature, and
  the README's selftest line stays true. A feature with no self-test coverage is not done.
  Then run `npm run example` and commit what changes under `examples/selftest/` (the committed
  self-test player); `npm test` fails while it is behind. Never hand-edit that folder.
