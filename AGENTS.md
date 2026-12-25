# Working on this repo

Read [CONTRIBUTING.md](CONTRIBUTING.md) first: the commands, what each file is, and what a change has to bring.

- Every feature or changed behaviour also extends the self-test in `flows/selftest/`. Then run `npm run example` and commit
  what changes in `examples/selftest/`. Never edit that folder by hand.
- A command, option, setting or variable that changes: run `npm run reference`, which writes it into `docs/reference.md`.
- The page of the player is in `src/page/`: plain scripts and styles, without anything from outside.
- A new version number publishes a new build. It is in `package.json`, `package-lock.json`, `src/made.ts` and `CHANGELOG.md`.
