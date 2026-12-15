# Paste into your AGENTS.md / CLAUDE.md

- **Prove a flow when asked** ("prove it", "show me it works", "record it"): run the flow's happy
  path with `npm run prove -- <flow…> [--project web|web-phone] [--against local|staging]`
  (specs in `flows/<project>/<flow>.proof.ts`; write one there first if the flow has none, using
  `proof.step`, `proof.hint` and `proof.check`). Publish the run folder it prints
  (`out/<run>/`: `index.html`, the `.webm` files, `summary.md`) as a private page or attach it,
  and reply from its `summary.md`, never from memory of the run. Happy path only unless asked.
  Never run it as part of a check or a commit hook.
