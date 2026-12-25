# Changelog

A new version number means a new build on the `release` branch. Until 1.0.0, the middle number
goes up when a proof's result, or what it writes, can change.

## 0.5.0

The evidence is of the right page, at the right moment, in the right step, and names the version.

**What can change for you**

- The video follows whoever acts. `shown` now only says whose page it begins with, and it fails the proof
  when it names someone the flow never opens.
- Recordings are made by the tool for every page and window. In `run.json` a proof has `clips` (whose
  page, from when) and `cuts` (which one is on screen from when). `video` and `extraVideos` are still there.
- In `run.json`, `step` in `trail` and `visits` is -1 for what came before the first step. It used to be 0.
- The commit is the app's own. It used to be the commit of the folder the proofs are in. When the app's
  can't be found it is "not known": pass `--commit`, or `--app` with the app's folder.
- `--base-url` is shown as the place a run was against. It used to say "local".
- Updating a player matches a proof by its project, file and full title only. After a rename both are
  kept, and say so. The headline speaks for the proofs just recorded and counts the kept ones apart.
- `prove --into` with a wrong path stops before recording, and an update that fails fails the command.
- `proof.step`, `proof.check` and the others refuse a text that isn't one.
- `exportFlow` takes a map of recordings. A single recording still works for a proof with one page.

**New**

- Checks show the page they looked at, a second page beside it when they looked at two, and what they tested.
- Playwright's own `page` is filmed like any actor's, and an actor's browser gets everything your config's
  `use` says, such as permissions and headers.
- A check's picture and mark are within a tenth of a second of the moment it held.
- Notes, pages and server rows from before the first step have their own place.
- Server rows with another proof's trace are left out, rows matched only by time are set apart, and
  made-up rows and answers the flow gave itself are labelled.
- A crash, a kill or Ctrl+C keeps what was recorded. Two runs in the same minute don't mix.
- Diagram arrows for server work lead to their moment.
- A proof without a page (only the server is asked) has its timeline.

## 0.4.0

Green means a check held, and every result says what it is.

**What can change for you**

- A check that tests nothing now fails, at its line, and the message shows what to write: a click, a
  pause, a page load, a bare element, or a value nobody compares. For another assertion library, or
  a helper of your own, give back `true`.
- A proof with no checks fails. So does one whose failed check was caught (`.catch`, `try`).
- A forgotten `await` on `proof.check`, `proof.step`, or an assertion inside a check fails the proof.
- `proof.check` that is given `false` fails. It used to pass.
- A click, a fill or a wait that can't be done gives up after 10 seconds instead of using up the
  whole test. Waits with no limit of their own are covered too, so give a long one its `timeout`, or
  set `actionTimeout` in your config.
- Results: skipped proofs are no longer counted as failed. A chosen proof that never started is
  listed as "Did not run", and fails the command.
- Tests in a project named `setup` are treated like any other: they are in the player if they use `proof`.
- `summary.md` starts with the result ("4 proved, 1 failed"), and `run.json` has new `verdict` values
  (`unchecked`, `unrun`, `stopped`, `skipped`, `known`). `failed` now means only failed.
- `prove` stops when a flow name doesn't exist. It used to leave it out in silence.
- With your own fixtures: call `told.settle()` before the contexts close, and throw what it gives back.

**New**

- `proof.check` takes a function with several assertions.
- `proof.step("…", work)` runs the work and gives back what it gives back. It used to be skipped.
- `proof.notCovered("…")` lists what a proof does not show, next to its result.
- A failure is marked where it happened, also outside a check, with one plain sentence about what was
  expected and what was seen, the last picture before it, and what the app itself did wrong meanwhile.
- A run with a failure opens on the proof that failed, at that moment.
- With retries, the last try counts and earlier ones are one click away.

## 0.3.0

Saving a page and tagging requests no longer touch the app under test.

**What can change for you**

- A request that a real browser blocks (a cross-site call the other side does not allow) is now
  blocked in the proof too. Tagging used to answer those permission checks with "yes", so a proof
  that passed may now fail, and it is right to.
- Requests are tagged with `traceparent` only when a trail is set (`PROOF_TRAIL`, or the reporter's
  `trail`). If you read the tags some other way, set `test.use({ stampTraces: true })`.
- If your API is on another address and you want its server rows matched, list it:
  `test.use({ stampAlso: ["https://api.example.com"] })`. It must accept the `traceparent` header.
- A saved page no longer contains files behind links, text that was not on screen (hidden blocks,
  unchosen options, closed details), or attributes only scripts read. Its links and forms do nothing.

**Fixed**

- Saving a page (`proof.snapshot`, and every failing check by default) opened every link on it as
  the signed-in user, sign-out and unsubscribe links included, and packed the files behind them into
  the player. It now sends no request at all. What it can't keep is named in the player.
- Saving a page no longer scrolls it, adds attributes to it, or asks a canvas for a context.
- A sign-in token was sent on when the app redirected a tagged request to another site.
- The browser's cache was off while requests were tagged.
- Text with `$` inside a frame came out wrong in a saved page.
- A saved page opened in its own tab could run script and load files from other servers.
