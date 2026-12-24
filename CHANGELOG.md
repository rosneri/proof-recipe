# Changelog

A new version number means a new build on the `release` branch. Until 1.0.0, the middle number
goes up when a proof's result, or what it writes, can change.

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
