# Changelog

A new version number means a new build on the `release` branch. The first number goes up
when a proof's result, or what you get, can change.

## 4.5.0

**New**

- A theme: `--theme <file.css>`, `PROOF_THEME` or the reporter's `theme` puts your own colours and fonts on the player
  and its videos. Fonts and pictures the file names with `url()` go inside the page.

## 4.4.0

**New**

- New: `proof-recipe artifact` makes one HTML file with everything inside, to publish as a claude.ai artifact.

**Better**

- A player plays its recordings in a viewer that puts the page together piece by piece, such as a chat's preview of an
  HTML file. There it said "It should be beside this page".
- A player shows and plays its recordings where a page may run scripts and may not have a video, such as that preview.
  It draws them itself.
- A mark on the timeline keeps the keyboard's focus when a recording's length arrives.

## 4.3.0

**New**

- New: `export --minimal` gives the recording with only the caption of each check.
- New: `export --pause 2` sets how long the video stands on each check.
- New: `proof.check(…, { pause: 3 })` sets it for one check, in the player and the video.
- An exported video now stands 1.5 seconds on a check that held.

**Better**

- A check scrolls what it looked at into view, and waits for a panel that slides in, so the recording shows it.
- `export --minimal` leaves out a check of a value that no page shows.
- An exported video says a check only while it stands on what the check saw.

## 4.2.0

**What can change for you**

- A proof stands still for about half as long at each check, step and click, in the player and in the exported video. So a
  video is much shorter. A player made before is timed the new way when you export it with this version.
- An exported video stands on a check that held for only a moment, and not at clicks or steps. A failure still stays
  long enough to read. It no longer rings where a click was.
- The line of the timeline in an exported video moves on every picture.
- New: `export --no-layout` gives the recording of the app alone.
- An exported video is no longer smeared for a moment after the picture changes. A video is a little larger.

## 4.1.0

**What can change for you**

- The player shows one proof at a time. **All on one page**, its button and the F key, is gone. **All proofs** (or L) still
  lists them all, and ↑ ↓ go from one to the next. Printing prints the proof that is on screen.

## 4.0.1

- With Playwright 1.66, `prove` says again that the app doesn't answer, and ends with 5, instead of recording a run of failures.
- A click or a typed field inside a frame of another site, such as a payment form, is pointed at where it is. With Playwright's default headless browser the pointer was as far off as the frame is from the page's corner. When the page had only just scrolled to a frame, the pointer could also stand on the picture from before that.
- With some fonts the clock in an exported video was a few pixels narrower than in the player.

## 4.0.0

Easy to send, and compare.

**What can change for you**

- An exported video is an MP4 (H.264), which GitHub, Safari, QuickTime and PowerPoint play: `videos/<name>.mp4`. Where the
  browser can't make one it is a WebM as before, and the command says why.
- `exportFlow()` returns `{ video, kind, length, why }`. Before, it returned the bytes of a WebM.
- A failure is red in the video, as it is in the player. It was amber.
- A run's folder has a name you can read: `out/2026-01-03-0905-local-checkout`. It was `out/20260103-0905-local`.

**New**

- Before and after: `prove --before last` (or a run's folder) shows each proof beside its recording on the version before, and says
  which checks are new, gone, or came out another way. `update --keep-before` does it in a player you have. What is before doesn't count.
- A mask you set since then can't cover the recording before, so its texts are searched for what the mask hides, and the player says so.
- An update says the same of each proof it records again.
- `proof-recipe runs` lists the runs on this machine, and `proof-recipe clean` removes old ones after showing which.
- `proof-recipe export` takes a player someone sent you, whatever the file is called. `--max 10` keeps a video under 10 MB,
  and `--cut` keeps only the seconds around each check.
- `proof-recipe pr` makes a clip and a short summary for a pull request, and `proof-recipe post <number>` posts them. A player that is
  not safe to send is refused, unless `--although-unsafe` says why it may be.

**Better**

- `export` of a player that is not safe to send says so and ends with 3.
- `pr` also refuses a run that was cut off, because nobody searched it for the run's own secrets.
- `runs`, `clean`, `export`, `pr` and `post` find the runs where the config says that they go, and take `--config`.
- A link with a sign-in in it (`https://name:password@…`) is shown without it.
- Recordings of any size can be exported. Above about 75 MB Chromium refused them.
- In Compare, a step without a check is pictured after what was done in it, and not before.
- A busy two-minute proof is exported in 45 seconds with 1.6 GB of memory, as 31 MB. It took 346 seconds, 7.4 GB and 163 MB.

## 3.0.0

Easy to install and use: three commands from nothing to a proof of your own app.

**What can change for you**

- The command says how a run ended: `0` proved, `1` a proof failed, `2` something is typed or set wrong, `3` a secret was
  found, `4` no browser, `5` the app doesn't answer. Before, everything that was not `0` was `1`.
- What is misspelt is refused, with what was probably meant: a flow, an option, a setting, a `PROOF_` variable, a field of
  a variation. Some of these were passed over in silence.
- Runs and kept sign-ins are in `out/` and `.auth/` beside the config, and not in the folder the command was called from.
- A trail module that can't be loaded stops the run. It gave a warning, and a lane that was empty.
- In `variations()`, the fields `skip`, `fail`, `fixme`, `slow`, `only`, `tag`, `annotation` and `use` now act on that
  variation's test. An entry that had one of these as data of its own needs another name for it.
- Without `--project`, a flow is recorded in every project it is in, and `prove` alone records every flow.
- A player that shows one of the run's own secrets on screen at a step or a check is "Not safe to send". Before, only
  texts and saved pages were searched.
- Flows are recorded at full speed, but for a tenth of a second at each check. `PROOF_MIN_HOLD=500` brings the old pause after each check back.
- `summary.md` says what the player carries, and first of all when it is not safe to send.
- One rule for a deployment's address: `PROOF_<NAME>_URL` is the one of `--against <name>`, and of `PROOF_AGAINST`.

**New**

- `proof-recipe init` sets proofs up in a repo, and `proof-recipe prove`, `update`, `export` and `search` run from it. No
  clone of this repo is needed. Each has `--help`.
- `--title` and `--link` say at the top what the proofs are about, such as a pull request.
- One claim at two screen sizes: `use: { ...devices["iPhone 15"] }` in a variation.
- `run.json` has a `format` number, and [a page](docs/run-format.md) that describes it.
- A short README, [one reference page](docs/reference.md), and instructions and a skill for a coding agent. They come with
  the package.

**Fixed**

- A run without a browser, without the app, or with a flow that doesn't load says what to do, and leaves no half player.
- The types of flows in a CommonJS repo.
- A proof that failed on a kept sign-in says how old that was, and the next run signs in anew.
- A test with a `baseURL` of its own is stamped with that address and its version.
- A long page of proofs keeps its place while it is still being built.

## 2.0.0

Clear to watch: someone who has never seen the tool understands a proof in two minutes.

**What can change for you**

- The player is a new page. Everything the old one had is there, but not where it was: the switches are in one
  settings menu (⚙), and "Show all" is "All on one page". A failed proof opens on its reason and a picture;
  the moment is one click away.
- Times count the holds. 1× is real speed, the video stands still on each check long enough to read it, and
  that counts: a check at 12.3 s of the recording can be "0:21" in the player, the video and `summary.md`.
  `at` in `run.json` is still the recording's own second. Playing slowly around checks is gone.
- An exported video begins with a card: the claim, the result and the version, for 3 to 8 seconds.
- `npm run export -- --no-slow` is now `--no-hold`. The old name works. The same goes for `slow` and `hold` in code.
- `playerOf` and `readPlayer` have no `diagrams`: they are drawn from the run.

**New**

- Each click and each field that is typed in is pointed at, in the player and the exported video. The player
  draws it, so your page and the evidence are not touched and nothing gets slower.
- The first screen says the result and why, the claim, the version, where and when, over a real picture.
- "Run this yourself": the exact command that records a proof again.
- A link opens a proof at a check, a step or a second. In a file, the same key copies where it is in words.
- Every proof with its result is one click (or L) away, and the browser's tab says the result.
- Full screen keeps the caption, the timeline and the keys, and shows a phone's recording whole.
- The page works on a phone, by keyboard and with a screen reader, in light and dark.
- Compare lines the variations up by step, with pictures.
- A large player opens at once: recordings and saved pages are read when they are needed.
- Without scripts the file still shows the results, the steps, the checks and a picture.

**Fixed**

- The recording stands on what a check saw. It could stand up to a tenth of a second before it.
- A window opened after a password was typed could see an error from the masks.
- The recording could still show the page before when a slow page came at last. The check's own picture is shown there.
- A window smaller than `recordingSize` is filmed at its own size, without a grey border.
- Some browsers kept an old picture on screen when a check was picked right after the player opened.
- A check that was tried again and then held is one check, not a failure beside it.
- Diagrams: arrowheads that were missing in all but the first drawing, cropped pictures, failed checks that were left
  out of a full card, and failed reads that were folded away as "1 read".

## 1.0.0

Honest and safe: green can be believed, and you know what a player carries before you send it.

**What may turn red, and how to fix it**

Some proofs that passed will fail now. Each message says what to write.

- A check that was `false`, that tests nothing, or that gives back something other than `true`, such as a
  count. From another assertion library, or a helper of your own, give back `true`.
- A proof with no checks, one whose failed check was caught (`.catch`, `try`), or one that never started.
- A check that failed and was caught, when a later one with the same words tests something else.
- A helper with a check in it that nobody waits for.
- Work inside a step. It used to be skipped; now it runs, and can fail.
- A forgotten `await` on a check, a step, or an assertion inside a check.
- A proof marked with `test.fail` that broke outside a check.
- A saved sign-in that ran out or is for another address, when the flow doesn't say how to sign in again.
- A run that wrote one of its own secrets. Mask it, or say by name that it is harmless (`--harmless`).
- A mask that is written wrong.
- `shown` naming someone the flow never opens, a flow name or an `--into` path that doesn't exist, and a text
  given to `proof.step` or `proof.check` that isn't one.
- A check that compares an element or a promise itself (`expect(page.locator("h1")).toBeTruthy()`), and an assertion
  that is written in a check but belongs to nothing that was waited for.
- An `--app` folder that doesn't exist.
- A click, a fill or a wait that can't be done gives up after 10 seconds. Give a long one its `timeout`, or set
  `actionTimeout` in your config.

**What can change for you: what is hidden**

- Addresses keep their path and the names of their parameters, not the values. List the ones to keep:
  `test.use({ safeParams: ["id"] })`.
- `htmlMask` is now `mask`, and hides in the recording, the pictures and every text too. The old name works.
- `signedIn` takes how a person signs in, and signs them in when it has to. The setup project and
  `flows/setup/sign-in.setup.ts` are gone from this repo; a path to a saved state still works.
- Proofs made by earlier versions are marked "Made before honest results" and counted apart. Updating a player
  cleans its old saved pages and addresses. What an update takes out is in `<player>.replaced/` beside the
  player, no longer inside it.
- `index.html` has every picture and saved page inside, each once. `shots/` and `snaps/` are only for tools.
- `run.json` has `carries`, `found`, `searched` and `madeWith`.

**What can change for you: results**

- A test that never asks for `proof` is not a proof, also when it uses this package's `page`.
- Results: skipped proofs are no longer counted as failed. A chosen proof that never started is
  listed as "Did not run", and fails the command.
- Tests in a project named `setup` are treated like any other: they are in the player if they use `proof`.
- `summary.md` starts with the result ("4 proved, 1 failed"), and `run.json` has new `verdict` values
  (`unchecked`, `unrun`, `stopped`, `skipped`, `known`). `failed` now means only failed.
- With your own fixtures: call `told.settle()` before the contexts close, and throw what it gives back.

**What can change for you: the evidence**

- The video follows whoever acts. `shown` now only says whose page it begins with, and it fails the proof
  when it names someone the flow never opens.
- Recordings are made by the tool for every page and window. In `run.json` a proof has `clips` (whose
  page, from when) and `cuts` (which one is on screen from when). `video` and `extraVideos` are still there.
- In `run.json`, `step` in `trail` and `visits` is -1 for what came before the first step. It used to be 0.
- A new file in the app's folder counts as a change not committed yet.
- `--repeat-each` gives each repeat a proof of its own.
- An update keeps the earlier proof when the new one was skipped, and replaces it when the new one failed, also when that
  recorded nothing.
- The commit is the app's own. It used to be the commit of the folder the proofs are in. When the app's
  can't be found it is "not known": pass `--commit`, or `--app` with the app's folder.
- `--base-url` is shown as the place a run was against. It used to say "local".
- Updating a player matches a proof by its project, file and full title only. After a rename both are
  kept, and say so. The headline speaks for the proofs just recorded and counts the kept ones apart.
- `exportFlow` takes a map of recordings. A single recording still works for a proof with one page.

**New**

- `mask` hides an element or a value in everything the tool makes, before the first frame. What is typed into
  a password field is always hidden.
- Every player lists what it carries, and every run is searched for its own secrets before you send it.
  `npm run search -- <player>` looks at a player you already have.
- `proof.check` takes a function with several assertions.
- `proof.step("…", work)` runs the work and gives back what it gives back. It used to be skipped.
- `proof.notCovered("…")` lists what a proof does not show, next to its result.
- A failure is marked where it happened, also outside a check, with one plain sentence about what was
  expected and what was seen, the last picture before it, and what the app itself did wrong meanwhile.
- A run with a failure opens on the proof that failed.
- With retries, the last try counts and earlier ones are one click away.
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

**For this repo**

- Every pull request is checked, ten faults planted in the player must each be noticed, and a release first
  makes one proof from the packed file. Releases are tagged.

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
