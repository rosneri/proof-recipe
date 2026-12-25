# Proof run, 2026-12-24T21:39:20.282Z

Proved 7 of 7 flows against local (http://localhost:3000), commit 9e2595d.

- **ada signs in and lands on her account** (selftest): proved, 4 steps, 4 server actions, 3 noted by the test.
- **a member changes their display name** (selftest): 3 of 3 variations proved, forking at step 2.
  - **Short: Ada is signed in and changes her display name to the short name Ada L. Harbor saves it exactly as typed, and the header shows Ada L.** (selftest): proved, 2 steps, 2 server actions, 1 noted by the test.
  - **Padded: Ada types her full name with extra spaces before and after it. Harbor trims the spaces, saves Ada Lovelace, and the header shows the trimmed name.** (selftest): proved, 2 steps, 2 server actions, 1 noted by the test. Recorded later: local, commit 9e2595d, 2026-12-24T21:40:04.857Z.
  - **Names Over 24 Characters Are Refused: Ada types a name longer than 24 characters. Harbor refuses it with a message about the limit, and her name stays Ada in the header.** (selftest): proved, 2 steps, 2 server actions, 1 noted by the test.
- **the profile page is kept as HTML, fields and all, without its secrets** (selftest): proved, 2 steps, 2 server actions.
- **grace sees the name ada saved** (selftest): proved, 4 steps, 4 server actions, 2 noted by the test.
- **ada renames herself on her phone** (selftest): proved, 2 steps, 2 server actions.

## Diagrams

### ada signs in and lands on her account

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  participant p2 as test
  Note over p0,p2: 1 · Open her account while signed out (0.0 s)
  p0->>p1: opens /sign-in via /account
  p0->>p1: action_of_step_1
  Note right of p0: ✓ She is sent to the sign-in page
  Note over p0,p2: 2 · Try a wrong password (1.5 s)
  p0->>p1: action_of_step_2 · write
  Note right of p0: ✓ Harbor says the details do not match
  Note over p0,p2: 3 · Sign in with the right password (2.5 s)
  p0->>p1: action_of_step_3 · write
  p2-->>p2: sign_in · write
  p0->>p1: opens /account via /welcome
  Note right of p0: ✓ She lands on her profile
  Note right of p0: ✓ The header greets her by name
  p2-->>p2: new_sign_in_email_sent · write
  Note over p0,p2: 4 · Read her profile back (4.0 s)
  p0->>p1: action_of_step_4 · write
  p2-->>p2: read_profile · read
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
  Note over p0,p2: 1 · Sign in and open the profile (0.0 s)
  p0->>p1: opens /sign-in
  p0->>p1: opens /account via /welcome
  p0->>p1: action_of_step_1
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Ada L.#quot; and save (1.5 s)
  p0->>p1: action_of_step_2 · write
  p2-->>p2: save_profile · write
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
  Note over p0,p2: 1 · Sign in and open the profile (0.0 s)
  p0->>p1: opens /sign-in
  p0->>p1: opens /account via /welcome
  p0->>p1: action_of_step_1
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Ada Lovelace#quot; and save (1.5 s)
  p0->>p1: action_of_step_2 · write
  p2-->>p2: save_profile · write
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
  Note over p0,p2: 1 · Sign in and open the profile (0.0 s)
  p0->>p1: opens /sign-in
  p0->>p1: opens /account via /welcome
  p0->>p1: action_of_step_1
  Note right of p0: ✓ The profile form shows
  Note right of p0: ✓ The name starts as Ada
  Note over p0,p2: 2 · Type the name #quot;Augusta Ada King, Countess of Lovelace#quot; and save (1.5 s)
  p0->>p1: action_of_step_2 · write
  p2-->>p2: save_profile · write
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

### the profile page is kept as HTML, fields and all, without its secrets

```mermaid
sequenceDiagram
  participant p0 as ada
  participant p1 as app
  Note over p0,p1: 1 · Sign in and open the profile (0.0 s)
  p0->>p1: opens /sign-in
  p0->>p1: opens /account via /welcome
  p0->>p1: action_of_step_1
  Note right of p0: ✓ The profile form shows
  Note over p0,p1: 2 · Fill in the form (1.0 s)
  p0->>p1: action_of_step_2 · write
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
  Note over p0,p3: 1 · Ada signs in (0.0 s)
  p0->>p2: opens /sign-in
  p0->>p2: opens /account via /welcome
  p0->>p2: action_of_step_1
  Note right of p0: ✓ Ada's profile shows
  Note over p0,p3: 2 · Ada renames herself (1.0 s)
  p0->>p2: action_of_step_2 · write
  Note right of p0: ✓ Harbor says it is saved
  p3-->>p3: profile_changed_audit · write
  Note over p0,p3: 3 · Grace signs in as an admin (2.0 s)
  p1->>p2: opens /sign-in
  p1->>p2: opens /admin/crew via /welcome
  p1->>p2: action_of_step_3 · write
  Note right of p1: ✓ Grace lands on the crew list
  Note right of p1: ✓ The list shows Ada's new name: one row for her, written as Ada Lovelace (member), where it read Ada (member) before the change, and no second row under the old name
  Note over p0,p3: 4 · Grace opens billing and looks for Ada's invoice (3.5 s)
  p1->>p2: action_of_step_4 · write
  p1->>p2: opens /admin/billing
  Note right of p1: ✓ The billing tab shows without a reload
  p3-xp3: look_up_invoice · read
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
  Note over p0,p1: 1 · Sign in on the phone (0.0 s)
  p0->>p1: opens /sign-in
  p0->>p1: opens /account via /welcome
  Note right of p0: ✓ The profile shows
  p0->>p1: action_of_step_1
  Note over p0,p1: 2 · Change the name and tap Save (1.0 s)
  Note right of p0: ✓ It was saved
  p0->>p1: action_of_step_2 · write
```

```mermaid
flowchart LR
  subgraph a0["ada"]
    p0_0["/sign-in"]
    p0_1["/account<br/>✓ The profile shows<br/>✓ It was saved"]
  end
  p0_0 -. "1 · Sign in on the phone via /welcome, /start" .-> p0_1
```
