# What each test guards

`npm test` runs the unit tests. `npm run test:browser` runs `browser/`, against small sites it starts
itself. `npm run selftest` records Harbor and then uses its player as a reader does, and `npm run planted`
breaks that player in ten ways and expects each to be noticed.

The deep review before 1.0.0 found fourteen serious problems. Each happened for real before it was
fixed, and has a test that fails when it comes back:

| The problem | The test |
| --- | --- |
| A check that is false, or tests nothing, got a green tick | `browser/results.spec.ts`: a check is green only when it tested something and all of it held |
| A proof that failed outside a check looked proved | `browser/results.spec.ts`: marks what broke in its step, with a picture |
| A second person's checks were shown over the wrong page | `browser/whose-page.spec.ts`: a check is about the page it looked at, both when it looked at two |
| The first screen didn't say the result | `browser/results.spec.ts`: the player opens on the failure, and says the result first |
| The picture and the mark weren't of the moment the check held | `browser/moments.spec.ts`: measured on a page that shows a clock |
| Tagging requests hid real errors, and could pass a sign-in token on | `browser/tag.spec.ts`: a save the browser blocks stays blocked; a redirect to another site carries neither |
| A note before the first step put later things under the wrong step | `browser/lane.spec.ts`: each proof has its own rows, in their step and at their moment |
| The server lane showed another proof's work, or made-up rows as real | `browser/lane.spec.ts`: the same test; made-up rows and a source that fails are said |
| Skipped, retried and expected-to-fail proofs got the wrong result | `browser/results.spec.ts`: gives each proof its result, and counts each once; the runs after it |
| Saving a page opened every link on it | `browser/capture.spec.ts`: saving opens no link, packs no file behind one, and sends no request at all |
| Masked values stayed readable in the recording and pictures | `browser/masks.spec.ts`: a masked element shows nothing of itself, wherever its text is |
| Tokens and passwords in addresses were stored | `browser/carries.spec.ts`: no planted secret is left in any text it writes or prints |
| The commit on a proof was the wrong repository's | `version.test.ts` |
| Proofs were lost or replaced | `browser/nothing-lost.spec.ts`; `update.test.ts` |
