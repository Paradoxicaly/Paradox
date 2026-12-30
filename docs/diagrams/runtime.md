# Runtime diagrams

**Proposed design · December 25, 2026, revised December 26 after an [independent review](../research/architecture-review.md).** These pictures summarize contracts written elsewhere. If a diagram and its linked document disagree, the document wins. Solid lines belong to the first release unless a caption says otherwise. Dashed lines come later, except in the first picture, where hook reports are dashed because they only report.

[Overall](#overall-system) · [Desktop](#desktop-processes) · [Host](#host-internals) · [Agent execution](#agent-execution) · [Manager](#manager) · [Knowledge](#knowledge) · [Synchronization](#synchronization) · [Authentication](#authentication) · [Database](#database-relationships) · [Event sequence](#event-sequence) · [Plugins](#plugins)

## Overall system

The host owns state, files and processes, and it lives inside the app. Codex and the terminal helper start as children of the app. From M2 they can outlive a crash. [Architecture](../ARCHITECTURE.md)

```mermaid
flowchart LR
  subgraph mac["Your Mac"]
    subgraph app["Paradox app"]
      window["Windows"]
      host["Host<br/>one per data folder"]
    end
    state[("State and index<br/>SQLite")]
    vault[("Vault<br/>Markdown files")]
    repos["Repositories<br/>and worktrees"]
    codex["Codex app-server"]
    term["Terminal helper<br/>holds every terminal"]
    claude["Claude Code<br/>unmodified"]
  end
  openai["OpenAI"]
  anthropic["Anthropic"]
  later["Later clients<br/>M3 over SSH<br/>M5 in a browser<br/>M6 by relay"]
  window <-->|message port| host
  host --- state
  host --- vault
  host --- repos
  host <--> codex
  host <--> term
  term <--> claude
  claude -.->|hook reports| host
  codex <--> openai
  claude <--> anthropic
  host <-.-> later
```

## Desktop processes

The window sees a few typed functions. The port to the host stays in the preload script, and no window ever holds a credential. Closing every window leaves the app in the menu bar. [Boundaries](../ARCHITECTURE.md#boundaries) · [Shell choice](../TECH_STACK.md#desktop-shell--electron-over-tauri-and-native)

```mermaid
flowchart LR
  subgraph desktop["Paradox app"]
    ui["Sandboxed window<br/>panes, editor, diff, terminal view"]
    preload["Preload<br/>small typed bridge"]
    main["Main process<br/>windows, menu bar, dialogs, link checks"]
    host["Host<br/>its own process"]
    preview["Preview view<br/>own session, no bridge"]
  end
  subgraph kept["Can outlive the app from M2"]
    term["Terminal helper"]
    codex["Codex app-server"]
  end
  creds[("OS credential store<br/>device keys, from M3")]
  ui <-->|typed calls| preload
  preload <-->|message port| host
  main -->|starts it and hands over the port| host
  main -->|creates and destroys| preview
  creds -.- main
  host <--> term
  host <--> codex
```

## Host internals

Every request passes the same checks, and only committed intents reach the outside world. [Port contracts](../ARCHITECTURE.md#port-contracts) · [Outbox](../DATABASE.md#transactions-and-the-effect-outbox)

```mermaid
flowchart TB
  clients["Windows, later SSH bridge and browser"]
  subgraph host["Host"]
    gate["Message check<br/>shared schema, size, sender"]
    auth["Permission check<br/>on every call"]
    domain["State machines<br/>compare version, decide"]
    writer["Storage worker<br/>the only writer"]
    effects["Effect workers"]
    views["Queries and notices"]
  end
  state[("state.db")]
  term["Terminal helper"]
  adapters["Provider adapters"]
  git["Git and checks"]
  vault["Notes<br/>files and index.db"]
  clients --> gate --> auth --> domain --> writer --> state
  writer -->|committed intents| effects
  effects --> term
  effects --> adapters
  effects --> git
  effects --> vault
  effects -->|outcomes| writer
  state --> views
  views -->|which rows changed| gate
```

## Agent execution

A direct session has no plan and no manager. The two interfaces stay different, and both end at the same review surface. [Provider contract](../PROVIDER_INTEGRATIONS.md#capability-contract)

```mermaid
flowchart LR
  start["New session<br/>project, folder, provider, billing route"] --> kind{"Interface"}
  kind -->|structured| submit["Submit once<br/>save native IDs"]
  submit --> stream["Messages, approvals, usage"]
  stream --> done["Turn finished,<br/>interrupted or unknown"]
  kind -->|native terminal| launch["Launch in an owned terminal"]
  launch --> native["Provider's own chat<br/>and approvals"]
  native --> ended["Process ended"]
  done --> snap["Capture a snapshot"]
  ended --> snap
  native -->|end of a turn,<br/>or on request| snap
  snap --> review["Diff, comments, checks"]
  stream -->|approval or question| inbox["Inbox"]
  native -->|status report,<br/>session hooks| inbox
```

From M4, a managed task adds states that a crash cannot blur. This shows the common paths. The [lifecycle table](../AGENT_ORCHESTRATION.md#lifecycle-and-invariants) lists every permitted exit.

```mermaid
stateDiagram-v2
  [*] --> planned
  planned --> blocked: plan approved
  blocked --> ready: prerequisites and grants hold
  ready --> running: claimed with budget and fence
  running --> waiting: needs an answer
  waiting --> running: valid answer
  running --> verifying: work returned
  verifying --> accepted: evidence complete
  verifying --> retry_wait: approved repair
  retry_wait --> ready: fresh checks
  verifying --> failed: evidence fails
  running --> uncertain: outcome unknown
  uncertain --> verifying: evidence found
  uncertain --> failed: evidence found
  running --> cancelling: stop requested
  cancelling --> cancelled: exit confirmed
  cancelling --> uncertain: exit unconfirmed
  accepted --> [*]
  failed --> [*]
  cancelled --> [*]
```

## Manager

One approval covers bounded work. Integration is always a second decision. This is the full manager of M4. In M2 the user starts each task and the plan only tracks it. [Engineering manager](../ENGINEERING_MANAGER.md)

```mermaid
flowchart TB
  goal["Goal and limits"] --> draft["Planner drafts tasks,<br/>criteria and cost"]
  draft --> valid{"Host validates graph,<br/>scope, evidence, budget"}
  valid -->|rejected| draft
  valid -->|valid| approve{"User approves once"}
  approve -->|revise| draft
  approve -->|approved| run["Isolated attempts"]
  run --> combine["Combined candidate<br/>in a clean checkout"]
  combine --> verify["Independent checks,<br/>then independent review"]
  verify --> current{"Evidence complete<br/>and current?"}
  current -->|no| repair["One bounded repair"]
  repair --> run
  current -->|wrong plan| draft
  current -->|yes| decide{"Integration decision"}
  decide -->|approved| integrate["Recheck the target,<br/>then integrate"]
  decide -->|declined| keep["Keep the candidate<br/>for inspection"]
```

## Knowledge

Notes work without the right-hand side of this picture. In the first release an agent gets notes in two ways. The user picks an excerpt, which is previewed and recorded. Or the user opens one folder of project notes for its agents to read. Suggested excerpts arrive in M4, filter by scope before they rank, and pass through the same preview. [Memory system](../MEMORY_SYSTEM.md) · [Save protocol](../DATABASE.md#notes-files-and-database-together)

```mermaid
flowchart LR
  editor["Paradox editor"] --> save["Save protocol"]
  external["Another editor"] --> files[("Vault files")]
  save <--> files
  files --> scan["Watcher and rescan"]
  save --> rev["Revisions<br/>and conflicts"]
  scan --> rev
  rev --> index["Search, links, tags"]
  index --> human["The user searches<br/>and picks an excerpt"]
  human --> preview["Preview of what<br/>will be sent"]
  index -.-> filter["Filter by scope, destination<br/>and freshness"]
  filter -.-> packet["Suggested excerpts<br/>with sources"]
  packet -.-> preview
  preview --> agent["Codex message,<br/>or Claude's prompt"]
  files --> folder["Project notes folder,<br/>opened for agents"]
  folder --> agent
  preview --> log["Disclosure record"]
```

## Synchronization

**Remote view, M3.** A device loads a view, receives the rows that change and loads it again after a lost connection. [Protocol](../MULTI_DEVICE_SYNC.md#remote-view)

```mermaid
sequenceDiagram
  participant D as Second device
  participant H as Host
  D->>H: Connect, signed challenge, version range
  H-->>D: Welcome with host and limits
  D->>H: Open one session
  H-->>D: Its rows, each with a version
  H-->>D: Each row that changes
  Note over D,H: Connection lost
  D->>D: Show last known state and its time
  D->>H: Reconnect and open the session again
  H-->>D: Fresh rows
  D->>H: Did the message I sent arrive?
  H-->>D: Its stored result, or no record
```

**Notes on two machines, M5.** Content merges only where edits do not overlap. [Rules by data type](../MULTI_DEVICE_SYNC.md#synchronized-data)

```mermaid
flowchart LR
  a["Laptop edit<br/>from revision 7"] --> hub["Main host<br/>compares parents"]
  b["Desktop edit<br/>from revision 7"] --> hub
  hub --> q{"Do the edits overlap?"}
  q -->|no| merged["Revision with<br/>two parents"]
  q -->|yes| both["Keep both versions<br/>and open a conflict"]
  merged --> write["Save protocol<br/>on each machine"]
  both --> write
```

## Authentication

Windows on the same Mac need no pairing, because they live inside the app. From M3, a second device pairs once, then signs a fresh challenge each time. An optional account never appears here, because it cannot authorize anything. [Devices and revocation](../MULTI_DEVICE_SYNC.md#devices-pairing-and-revocation)

```mermaid
sequenceDiagram
  actor O as Owner
  participant D as New device
  participant S as SSH bridge
  participant H as Host
  O->>H: Start pairing, choose projects and actions
  H-->>O: One-time code
  D->>S: Run the fixed command
  S->>H: Join streams to the private socket
  D->>H: Public key and code
  H-->>D: Short phrase
  H-->>O: Same short phrase
  O->>H: Confirm the phrases match
  H->>H: Store fingerprint, scopes and expiry
  Note over D,H: Every later connection
  H-->>D: Challenge with host and nonce
  D->>H: Signature and version range
  H->>H: Check key, expiry, revocation and scope
  H-->>D: Welcome or refusal
```

## Database relationships

The main entities only. [All tables, keys and indexes](../DATABASE.md#logical-schema)

Sessions and evidence, M1 and M2:

```mermaid
erDiagram
  PROJECT ||--o{ REPOSITORY : contains
  PROJECT ||--o{ SESSION : contains
  REPOSITORY ||--o{ CHECKOUT : "checked out as"
  CHECKOUT ||--o{ SESSION : hosts
  SESSION ||--o{ TURN : has
  TURN ||--o{ ITEM : has
  SESSION ||--o{ APPROVAL : asks
  TURN }o--o| SNAPSHOT : "ends at"
  REPOSITORY ||--o{ SNAPSHOT : "captured as"
  CHECK_DEFINITION ||--o{ CHECK_RUN : defines
  CHECKOUT ||--o{ CHECK_RUN : "runs in"
  SNAPSHOT ||--o{ REVIEW_COMMENT : anchors
```

Plans and notes, M2:

```mermaid
erDiagram
  PLAN ||--|{ CRITERION : "judged by"
  PLAN ||--o{ TASK : contains
  PLAN }o--o| CHECKOUT : "works in"
  TASK |o--o| SESSION : "done in"
  CRITERION ||--o{ OPINION : "second opinion"
  NOTE ||--o{ NOTE_REVISION : "has history"
  NOTE ||--o{ SOURCE_LINK : cites
  ITEM ||--o{ SOURCE_LINK : "cited by"
  CHECK_RUN ||--o{ SOURCE_LINK : "cited by"
  NOTE_REVISION ||--o{ DISCLOSURE : "sent as"
```

Managed work and claims, M3 and M4:

```mermaid
erDiagram
  PLAN ||--o{ CANDIDATE : produces
  PLAN ||--o{ PLAN_VERSION : has
  PLAN_VERSION ||--o{ GRANT : approves
  TASK ||--o{ ATTEMPT : tries
  ATTEMPT }o--|| GRANT : "runs under"
  ATTEMPT ||--o{ RESERVATION : holds
  BUDGET ||--o{ RESERVATION : limits
  CANDIDATE ||--o{ INTEGRATION_DECISION : receives
  NOTE_REVISION ||--o{ CLAIM : supports
  CLAIM ||--o{ SOURCE_LINK : cites
  NOTE ||--o{ SHARE_RULE : "limited by"
```

## Event sequence

Accepted means recorded, not done. The gap between acting and recording is the one place where the outcome can be unknown. [Crash points](../DATABASE.md#transactions-and-the-effect-outbox)

```mermaid
sequenceDiagram
  participant W as Window
  participant H as Host
  participant DB as state.db
  participant E as Effect worker
  participant P as Provider or Git
  W->>H: Command with its own ID and the version seen, 8
  H->>DB: Commit state and intent together
  H-->>W: Accepted, now version 9
  H-->>W: Notice that the session changed
  E->>DB: Check again, mark started
  E->>P: Act once
  Note over E,P: Crash here, outcome unknown
  P-->>E: Result
  E->>DB: Commit outcome and state together
  H-->>W: Notice that the session changed
```

## Plugins

Third-party extensions wait until after version 1. The process gets handles, never paths, sockets or database access. [Extension model](../ARCHITECTURE.md#extension-model)

```mermaid
flowchart LR
  pkg["Pinned package"] --> manifest["Manifest<br/>rights, limits, protocol"]
  manifest --> consent{"User grants rights<br/>for one project"}
  consent -->|no| off["Stays disabled"]
  consent -->|yes| proc["Constrained process"]
  proc <-->|typed handles| broker["Host broker"]
  broker --> right{"Granted and<br/>in scope?"}
  right -->|yes| svc["Storage, network<br/>or command"]
  right -->|no| deny["Refuse and record"]
  proc -->|described panels| ui["Renderer draws<br/>the interface"]
  broker -->|crash loop, timeout, revoked| stop["Stop and quarantine"]
```
