# 8 proved, 1 skipped, 1 failed as expected

**Harbor: signing in, and changing your name** · https://github.com/rosneri/proof-recipe/tree/main/flows/selftest

Against local (http://127.0.0.1:4178), commit 2b785f5 (from the folder the app ran in on this computer, which had changes not committed yet), 2026-12-25T13:25:10.934Z.

What the player carries: 2.0 MB, 10 proofs, 10 recordings, 6 saved pages, 60 pictures.
- Signed in: ada, grace.
- Masked: recovery code (only on the pages of 1 proof).
- No known secrets found in the text, or on the pages at each step and check. What the recordings show in between is not searched.
- Not searched for, because they don't look like a sign-in: cookie "harbor".

<!-- Notes above this line are kept when the player is updated. -->

## Every proof

- ✓ **ada signs in and lands on her account** (selftest): proved.
  - Held: She is sent to the sign-in page; Harbor says the details do not match; She lands on her profile; The header greets her by name; Saving the page did not open its Sign out link
  - The app meanwhile: POST /api/session: 401
  - 4 steps, 5 server actions, 3 noted by the test
- **a member changes their display name** (selftest): 4 of 4 variations proved, forking at step 2.
  - ✓ **Short: Ada is signed in and changes her display name to the short name Ada L. Harbor saves it exactly as typed, and the header shows Ada L.** (selftest): proved.
    - Held: The profile form shows; The name starts as Ada; Harbor says it is saved; The header shows Ada L.
    - 2 steps, 4 server actions, 1 noted by the test
  - ✓ **Padded: Ada types her full name with extra spaces before and after it. Harbor trims the spaces, saves Ada Lovelace, and the header shows the trimmed name.** (selftest): proved.
    - Held: The profile form shows; The name starts as Ada; Harbor says it is saved; The header shows Ada Lovelace
    - 2 steps, 4 server actions, 1 noted by the test
  - ✓ **Names Over 24 Characters Are Refused: Ada types a name longer than 24 characters. Harbor refuses it with a message about the limit, and her name stays Ada in the header.** (selftest): proved.
    - Held: The profile form shows; The name starts as Ada; Harbor explains the limit; The header shows Ada
    - The app meanwhile: PUT /api/profile: 422
    - 2 steps, 4 server actions, 1 noted by the test
  - ✓ **On A Phone: Ada does the same on a phone. The short name is saved, and the header shows it.** (selftest): proved.
    - Held: The profile form shows; The name starts as Ada; Harbor says it is saved; The header shows Ada on a phone
    - 2 steps, 4 server actions, 1 noted by the test
- ✓ **the profile page is kept as HTML, fields and all, without its secrets** (selftest): proved.
  - Held: The profile form shows; The name is typed; The advanced details are open
  - 2 steps, 3 server actions
- ✓ **grace sees the name ada saved** (selftest): proved.
  - Held: Ada's profile shows; Harbor says it is saved; Grace lands on the crew list; The list shows Ada's new name: one row for her, written as Ada Lovelace (member), where it read Ada (member) before the change, and no second row under the old name; The billing tab shows without a reload; Grace is still on the billing tab
  - The app meanwhile: GET /api/invoices/ada: 404
  - 4 steps, 8 server actions, 2 noted by the test
- ✓ **ada renames herself on her phone** (selftest): proved.
  - Held: The profile shows; It was saved
  - 2 steps, 4 server actions
- – **a half-typed name survives a reload** (selftest): known failure. Harbor keeps no drafts yet. “The half-typed name is still there” did not hold. Expected the field “Display name” to hold "Ada Lov". Saw "Ada".
  - Held: The form is ready, with the name typed
  - Not covered: Drafts kept between two devices
  - 2 steps, 4 server actions
- – **a member pays the yearly dues** (selftest): skipped. Harbor has no payments yet.

## Diagrams

### ada signs in and lands on her account

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  participant p2 as test
  Note over p0,p2: 1 · Open her account while signed out (0:00)
  p0->>p1: opens /sign-in via /account
  Note right of p0: ✓ She is sent to the sign-in page
  Note over p0,p2: 2 · Try a wrong password (0:08)
  p0-xp1: session.create · write · refused
  Note right of p0: ✓ Harbor says the details do not match
  Note over p0,p2: 3 · Sign in with the right password (0:12)
  p2-->>p2: sign_in · write
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ She lands on her profile
  Note right of p0: ✓ The header greets her by name
  p2-->>p2: new_sign_in_email_sent · write
  Note over p0,p2: 4 · Read her profile back (0:19)
  p2-->>p2: read_profile · read
  p0->>p1: profile.read
  p0->>p1: opens /account
  Note right of p0: ✓ Saving the page did not open its Sign out link
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in<br/>✓ She is sent to the sign-in page<br/>✓ Harbor says the details do not match"]
    p0_1["/account<br/>✓ She lands on her profile<br/>✓ The header greets her by name<br/>✓ Saving the page did not open its Sign out link"]
  end
  p0_0 -. "3 · Sign in with the right password via /welcome, /start" .-> p0_1
```

### a member changes their display name › short

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  participant p2 as test
  Note over p0,p2: 1 · Sign in and open the profile (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Ada L.#quot; and save (0:06)
  p2-->>p2: save_profile · write
  p0->>p1: profile.update · write
  Note right of p0: ✓ Harbor says it is saved
  Note right of p0: ✓ The header shows Ada L.
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile form shows<br/>✓ The name starts as Ada<br/>✓ Harbor says it is saved<br/>✓ The header shows Ada L."]
  end
  p0_0 -. "1 · Sign in and open the profile via /welcome, /start" .-> p0_1
```

### a member changes their display name › padded

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  participant p2 as test
  Note over p0,p2: 1 · Sign in and open the profile (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Ada Lovelace#quot; and save (0:06)
  p2-->>p2: save_profile · write
  p0->>p1: profile.update · write
  Note right of p0: ✓ Harbor says it is saved
  Note right of p0: ✓ The header shows Ada Lovelace
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile form shows<br/>✓ The name starts as Ada<br/>✓ Harbor says it is saved<br/>✓ The header shows Ada Lovelace"]
  end
  p0_0 -. "1 · Sign in and open the profile via /welcome, /start" .-> p0_1
```

### a member changes their display name › too-long

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  participant p2 as test
  Note over p0,p2: 1 · Sign in and open the profile (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Augusta Ada King, Countess of Lovelace#quot; and save (0:06)
  p2-->>p2: save_profile · write
  p0-xp1: profile.update · write · refused
  Note right of p0: ✓ Harbor explains the limit
  Note right of p0: ✓ The header shows Ada
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile form shows<br/>✓ The name starts as Ada<br/>✓ Harbor explains the limit<br/>✓ The header shows Ada"]
  end
  p0_0 -. "1 · Sign in and open the profile via /welcome, /start" .-> p0_1
```

### a member changes their display name › on-a-phone

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  participant p2 as test
  Note over p0,p2: 1 · Sign in and open the profile (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Ada on a phone#quot; and save (0:06)
  p2-->>p2: save_profile · write
  p0->>p1: profile.update · write
  Note right of p0: ✓ Harbor says it is saved
  Note right of p0: ✓ The header shows Ada on a phone
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile form shows<br/>✓ The name starts as Ada<br/>✓ Harbor says it is saved<br/>✓ The header shows Ada on a phone"]
  end
  p0_0 -. "1 · Sign in and open the profile via /welcome, /start" .-> p0_1
```

### the profile page is kept as HTML, fields and all, without its secrets

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  Note over p0,p1: 1 · Sign in and open the profile (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The profile form shows
  Note over p0,p1: 2 · Fill in the form (0:04)
  Note right of p0: ✓ The name is typed
  Note right of p0: ✓ The advanced details are open
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile form shows<br/>✓ The name is typed<br/>✓ The advanced details are open"]
  end
  p0_0 -. "1 · Sign in and open the profile via /welcome, /start" .-> p0_1
```

### grace sees the name ada saved

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as grace
  participant p2 as app
  participant p3 as test
  Note over p0,p3: 1 · Ada signs in (0:00)
  p0->>p2: opens /sign-in
  p0->>p2: session.create · write
  p2->>p2: sign_in_email.queue · system
  p0->>p2: profile.read
  p0->>p2: opens /account via /welcome, /start
  Note right of p0: ✓ Ada's profile shows
  Note over p0,p3: 2 · Ada renames herself (0:04)
  p0->>p2: profile.update · write
  Note right of p0: ✓ Harbor says it is saved
  p3-->>p3: profile_changed_audit · write
  Note over p0,p3: 3 · Grace signs in as an admin (0:08)
  p1->>p2: opens /sign-in
  p1->>p2: session.create · write
  p2->>p2: sign_in_email.queue · system
  p1->>p2: crew.list
  p1->>p2: opens /admin/crew via /welcome, /start
  Note right of p1: ✓ Grace lands on the crew list
  Note right of p1: ✓ The list shows Ada's new name: one row for her, written as Ada Lovelace (member), where it read Ada (member) before the change, and no second row under the old name
  Note over p0,p3: 4 · Grace opens billing and looks for Ada's invoice (0:20)
  p1->>p2: opens /admin/billing
  Note right of p1: ✓ The billing tab shows without a reload
  p3-xp3: look_up_invoice · read · failed
  p1-xp2: invoice.read · read · failed
  Note right of p1: ✓ Grace is still on the billing tab
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ Ada's profile shows<br/>✓ Harbor says it is saved"]
  end
  p0_0 -. "1 · Ada signs in via /welcome, /start" .-> p0_1
  subgraph a1["grace"]
    p1_0["/sign-in"]
    p1_1["/admin/crew<br/>✓ Grace lands on the crew list<br/>✓ The list shows Ada's new name: one row for her, written as Ada Lovelace (member), where it read Ada (member) before the change, and no second row under the old name"]
    p1_2["/admin/billing<br/>✓ The billing tab shows without a reload<br/>✓ Grace is still on the billing tab"]
  end
  p1_0 -. "3 · Grace signs in as an admin via /welcome, /start" .-> p1_1
  p1_1 -- "4 · Grace opens billing and looks for Ada's invoice" --> p1_2
```

### ada renames herself on her phone

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  Note over p0,p1: 1 · Sign in on the phone (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The profile shows
  Note over p0,p1: 2 · Change the name and tap Save (0:04)
  p0->>p1: profile.update · write
  Note right of p0: ✓ It was saved
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile shows<br/>✓ It was saved"]
  end
  p0_0 -. "1 · Sign in on the phone via /welcome, /start" .-> p0_1
```

### a half-typed name survives a reload

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  Note over p0,p1: 1 · Sign in and type half a name (0:00)
  p0->>p1: opens /sign-in
  p0->>p1: session.create · write
  p1->>p1: sign_in_email.queue · system
  p0->>p1: profile.read
  p0->>p1: opens /account via /welcome, /start
  Note right of p0: ✓ The form is ready, with the name typed
  Note over p0,p1: 2 · Reload the page (0:05)
  p0->>p1: profile.read
  p0->>p1: opens /account
  Note right of p0: ✕ The half-typed name is still there
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The form is ready, with the name typed<br/>✕ The half-typed name is still there"]
  end
  p0_0 -. "1 · Sign in and type half a name via /welcome, /start" .-> p0_1
```
