# Proof run, 2026-12-21T09:06:52.272Z

Proved 7 of 7 flows against local (http://localhost:3000), commit 276d3b8.

- **a visitor counts up** (selftest): 3 of 3 variations proved, forking at step 2.
  - **once: Press Add one once** (selftest): proved, 2 steps, 2 server actions.
  - **twice: Press Add one twice** (selftest): proved, 2 steps, 2 server actions.
  - **thrice: Press Add one three times** (selftest): proved, 2 steps, 2 server actions.
- **a page is kept as HTML with its fields, frames and shadow roots** (selftest): proved, 2 steps, 2 server actions.
- **the recorder holds each step and the player can seek to it** (selftest): proved, 5 steps, 5 server actions, 2 noted by the test.
- **a visitor taps through on a phone** (selftest): proved, 2 steps, 2 server actions.
- **two people act in turn, each in their own recording** (selftest): proved, 4 steps, 4 server actions, 2 noted by the test.

## Diagrams

### a visitor counts up › once

```mermaid
sequenceDiagram
  participant p0 as visitor
  participant p1 as app
  Note over p0,p1: 1 · Show a page of its own (0.0 s)
  Note right of p0: ✓ The count starts at zero
  p0->>p1: action_of_step_1
  Note over p0,p1: 2 · Press the button once (1.0 s)
  Note right of p0: ✓ The count is 1
  p0->>p1: action_of_step_2 · write
```

### a visitor counts up › twice

```mermaid
sequenceDiagram
  participant p0 as visitor
  participant p1 as app
  Note over p0,p1: 1 · Show a page of its own (0.0 s)
  Note right of p0: ✓ The count starts at zero
  p0->>p1: action_of_step_1
  Note over p0,p1: 2 · Press the button 2 times (1.0 s)
  Note right of p0: ✓ The count is 2
  p0->>p1: action_of_step_2 · write
```

### a visitor counts up › thrice

```mermaid
sequenceDiagram
  participant p0 as visitor
  participant p1 as app
  Note over p0,p1: 1 · Show a page of its own (0.0 s)
  Note right of p0: ✓ The count starts at zero
  p0->>p1: action_of_step_1
  Note over p0,p1: 2 · Press the button 3 times (1.0 s)
  Note right of p0: ✓ The count is 3
  p0->>p1: action_of_step_2 · write
```

### a page is kept as HTML with its fields, frames and shadow roots

```mermaid
sequenceDiagram
  participant p0 as reader
  participant p1 as app
  Note over p0,p1: 1 · Open a page with every kind of content (0.0 s)
  p0->>p1: opens /evidence
  Note right of p0: ✓ The heading shows
  p0->>p1: action_of_step_1
  Note over p0,p1: 2 · Fill in the fields (1.0 s)
  Note right of p0: ✓ The name is typed
  p0->>p1: action_of_step_2 · write
  Note right of p0: ✓ The details are open
```

```mermaid
flowchart LR
  subgraph a0["reader"]
    p0_0["/evidence<br/>✓ The heading shows<br/>✓ The name is typed<br/>✓ The details are open"]
  end
```

### the recorder holds each step and the player can seek to it

```mermaid
sequenceDiagram
  participant p0 as visitor
  participant p1 as watcher
  participant p2 as app
  participant p3 as test
  Note over p0,p3: 1 · Show a page of its own (0.0 s)
  p0->>p2: opens /steps
  Note right of p0: ✓ The heading shows
  p0->>p2: action_of_step_1
  Note over p0,p3: 2 · Press the button (1.5 s)
  p0->>p2: action_of_step_2 · write
  Note right of p0: ✓ The count is one
  p3-->>p3: read_count · read
  Note over p0,p3: 3 · Press it again (3.0 s)
  p0->>p2: action_of_step_3 · write
  Note right of p0: ✓ The count is two
  p3-->>p3: count_reported · write
  Note over p0,p3: 4 · Finish, through a redirect (4.0 s)
  p0->>p2: action_of_step_4 · write
  p0->>p2: opens /done via /go-to-done
  Note right of p0: ✓ The done page shows
  Note over p0,p3: 5 · A second person looks on (5.0 s)
  p1->>p2: action_of_step_5 · write
  p1->>p2: opens /watch
  Note right of p1: ✓ They see the page
```

```mermaid
flowchart LR
  subgraph a0["visitor"]
    p0_0["/steps<br/>✓ The heading shows<br/>✓ The count is one<br/>✓ The count is two"]
    p0_1["/done<br/>✓ The done page shows"]
  end
  p0_0 -. "4 · Finish, through a redirect via /go-to-done, /almost" .-> p0_1
  subgraph a1["watcher"]
    p1_0["/watch<br/>✓ They see the page"]
  end
```

### a visitor taps through on a phone

```mermaid
sequenceDiagram
  participant p0 as visitor
  participant p1 as app
  Note over p0,p1: 1 · Open the page on a phone (0.0 s)
  p0->>p1: opens /phone
  Note right of p0: ✓ The heading shows
  p0->>p1: action_of_step_1
  Note over p0,p1: 2 · Tap the button (1.0 s)
  Note right of p0: ✓ It was tapped
  p0->>p1: action_of_step_2 · write
```

```mermaid
flowchart LR
  subgraph a0["visitor"]
    p0_0["/phone<br/>✓ The heading shows<br/>✓ It was tapped"]
  end
```

### two people act in turn, each in their own recording

```mermaid
sequenceDiagram
  participant p0 as buyer
  participant p1 as staff
  participant p2 as app
  participant p3 as test
  Note over p0,p3: 1 · The buyer opens the shop (0.1 s)
  p0->>p2: opens /shop
  Note right of p0: ✓ The shop shows
  p0->>p2: action_of_step_1
  Note over p0,p3: 2 · The buyer places an order (1.1 s)
  p0->>p2: opens /orders/:id
  Note right of p0: ✓ The order shows
  p3-->>p3: order_saved · write
  p0->>p2: action_of_step_2 · write
  Note over p0,p3: 3 · Staff open their page (2.1 s)
  p1->>p2: opens /staff
  Note right of p1: ✓ Staff see their page
  p1->>p2: opens /orders/:id
  p1->>p2: opens /orders/:id
  p1->>p2: action_of_step_3 · write
  Note over p0,p3: 4 · Staff look something up that is not there (3.1 s)
  p3-xp3: look_up_invoice · read
  Note right of p1: ✓ Staff are still on their page
  p1->>p2: action_of_step_4 · write
```

```mermaid
flowchart LR
  subgraph a0["buyer"]
    p0_0["/shop<br/>✓ The shop shows"]
    p0_1["/orders/:id<br/>✓ The order shows"]
  end
  p0_0 -- "2 · The buyer places an order" --> p0_1
  subgraph a1["staff"]
    p1_0["/staff<br/>✓ Staff see their page"]
    p1_1["/orders/:id<br/>✓ Staff are still on their page"]
  end
  p1_0 -- "3 · Staff open their page" --> p1_1
```
