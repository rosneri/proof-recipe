# The run's data

Every run writes `run.json` beside its player, and the player has the same data inside it. Other tools can
read it. The types are in the package: `import type { ProofRun } from "proof-recipe"`.

`format` is its version, now **1**. A field that is new doesn't change it. It goes up when a field goes away
or comes to mean something else, and the changelog then says what to do. A run without `format` was made
before 3.0.0.

Times called `at` are seconds on the recording, from its start, except in a `TrailRow`, where it is a date. The player's own clock is later than that,
because it stands still where there is something to read. Files are named from the run's folder. The recordings are inside `index.html`
and not beside it, unless they were too large for one page or `PROOF_INLINE=0` was set. A field
that isn't there means what "not" or "none" would.

```sh
# Every proof that is not proved, and why
jq -r '.flows[] | select(.triedAgain | not) | select(.verdict != "proved") | "\(.title): \(.error)"' run.json
```

## `ProofRun`: the whole file

| Field | What it says |
| --- | --- |
| `format` | The version of this data |
| `title` | What the run is about, in the words of whoever ran it |
| `link` | The web address of the change or ticket it belongs to |
| `against` | The name of where it ran: `local`, `staging` |
| `baseUrl` | The app's address |
| `commit` | The app's version, or `not known` |
| `commitNote` | How the version is known |
| `startedAt` | When it began, ISO 8601 |
| `unfinished` | Written while the run was going: `done` of its `of` tests had ended |
| `flows` | The proofs, in the order of the test files: a `ProvenFlow` each |
| `otherFailures` | How many tests of the run failed that don't use this tool |
| `madeWith` | The version of proof-recipe |
| `bytes` | How big the player is |

## `ProvenFlow`: one proof

| Field | What it says |
| --- | --- |
| `id` | Which test it is: project, file and full title. The same test has the same one in every run |
| `flow` | The flow's name: its file without `.proof.ts` |
| `title` | The test's title. A variation's is `claim › name` |
| `description` | What it shows, when the test says so |
| `project` | The Playwright project |
| `verdict` | What it came to: see below |
| `tries`, `triedAgain` | Which try this is. An earlier try stands after the last one, has `triedAgain` and is never counted |
| `before` | It is the same proof on the version before, to compare with. It also has `triedAgain`, so it is never counted |
| `failedAt` | When it failed, in seconds on the recording |
| `error`, `errorFull` | Why it is not proved, in one sentence, and the whole error |
| `notCovered` | What the flow says it does not show |
| `problems` | What the app did wrong meanwhile: an `AppProblem` each |
| `scenario` | Which variation of a claim it is: a `PlacedScenario` |
| `events` | Everything the test said, in order: a `ProofEvent` each |
| `trail` | What the server did: a `TrailRow` each |
| `trailRead`, `trailFailed`, `trailStandIn` | Whether the server's rows were read, why not, and whether they are made up |
| `untagged` | Addresses whose requests could not be tagged, so their rows are matched by time |
| `actors`, `shown` | The people the test opened, and the one whose recording comes first |
| `visits` | The pages they landed on: a `PageVisit` each |
| `clips`, `cuts`, `touches` | The recordings, which is seen from when, and where someone clicked or typed: `Clip`, `Cut`, `Touch` |
| `video`, `extraVideos` | The files of the first recording and of the others |
| `zeroAt` | The clock at second 0, in milliseconds since 1970 |
| `loadSeconds` | How long the first page took to load, which is not on the recording |
| `carries` | What its files hold that matters when they are sent: a `Carries` |
| `searched` | `known`: searched for the run's own secrets. `shapes`: only for what looks like a token |
| `found`, `lookLike` | Secrets that were found, and what only looks like one: a `Found` each |
| `recorded` | Where, when and of which version it was recorded, when that isn't what the run says |
| `again` | The command that records it again |
| `old` | Made before 1.0.0, when a check that was false could still look proved |
| `note` | What an update said about it |

| `verdict` | Meaning | Does it fail the run? |
| --- | --- | --- |
| `proved` | Every check held | no |
| `failed` | A check didn't hold, or the flow broke | yes |
| `unchecked` | It has no checks | yes |
| `unrun` | It was chosen and never started | yes |
| `stopped` | It was cut off before its end | yes |
| `skipped` | It was left out on purpose | no |
| `known` | It is marked as failing, and a check failed | no |

## `ProofEvent`: a step, hint, check or snapshot

| Field | What it says |
| --- | --- |
| `at` | When, in seconds on the recording |
| `kind` | `step`, `hint`, `check` (it held), `fail` or `snapshot` |
| `text` | What the test said |
| `takenAt` | The clock then, ISO 8601 |
| `shot`, `html` | The page's picture then, and the page itself as HTML |
| `still` | The recording doesn't show this moment, and the picture does |
| `missing` | What was on the page and could not be kept in `html` |
| `tested` | What a check tested, in words |
| `soft` | On a fail: `expect.soft` said it, so the flow went on |
| `severity` | `critical`, `major` or `minor`. Left out it counts as major |
| `pause` | Seconds a viewer stands on this check, when the flow says so |
| `why` | Why it failed: a `Why` |
| `outside` | It broke here, outside any check |
| `page`, `also` | Which of the `clips` it is about, and the other pages it looked at |
| `valuesOnly`, `notFilmed` | It looked at no page, or at one that isn't recorded |
| `before` | It was said before the recording began |
| `actor` | Who acted in a step |

`Why`: `sentence` (one plain sentence), `expected`, `seen`, and `full` (the whole error).

## The rest

| Type | Its fields |
| --- | --- |
| `PlacedScenario` | `group` (the claim), `groupDescription`, `name` (its key), `title`, `description`, `params` (what it sets), `forksAt` (the first step that isn't the same in all of them, from 0) |
| `AppProblem` | `at`, `step`, `actor`, `kind` (`page error`, `console error`, `failed request`), `text`, `times` |
| `Clip` | `file`, `actor`, `label` (as shown: "ada, window 2"), `from`, `until`, `missing` (why there is none) |
| `Cut` | `at`, `page`: from then on this page is seen |
| `Touch` | `at`, `page`, `kind` (`click` or `type`), `x`, `y`, `width`, `height` (as parts of the page, 0 to 1), `shot`. Never what was typed |
| `PageVisit` | `at`, `takenAt`, `actor`, `url`, `step`, `redirects` |
| `TrailRow` | `at`, `name`, `traceId`, `requestId`, `outcome`, `actor`, `effect`, `milliseconds`, `detail`, `source` (`test` for what the test noted), `standIn` (an answer the flow gave in the server's place), `step`, `matched` (`trace`, `request`, or only by `time`) |
| `Carries` | `signedIn`, `keptSignIns`, `sessions`, `masks`, `matched`, `notHidden`, `safeParams`, `onScreen` (secrets a page showed), `notSearched`. Names only, never values |
| `Found` | `name`, `where`, `harmless` |

Steps are counted from 0, and -1 is before the first.
