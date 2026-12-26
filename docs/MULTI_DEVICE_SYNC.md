# Continuity across devices

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** Nothing here has been built. Limits and periods are starting proposals. The order follows the owner's decision: an awake host first, offline data next, remote and always-on environments later.

**Applies from M3.** Until then the app accepts no commands from outside its own windows.

[Host protocol](ARCHITECTURE.md#communication-contract) · [Security rules](SECURITY.md#local-ipc-paired-devices-and-optional-accounts) · [Storage](DATABASE.md) · [Sequence diagram](diagrams/runtime.md#synchronization)

## Three different promises

| | Remote view | Synchronized data | Execution transfer |
|---|---|---|---|
| In the user's words | "Show me what is running on my Mac and let me steer it." | "My notes are on both machines, even offline." | "Continue this task on the other machine." |
| What moves | State to look at, commands to act | Notes, decisions, selected history | A checkpoint of files, plan and summary |
| What stays behind | Everything else | Processes, permissions, credentials | Processes, approvals, sign-ins, provider sessions |
| Who decides | The host | One writing host per object, or a merge rule | The source, until the target accepts |
| While the host sleeps | Last known state with its time | Works | Only from a checkpoint already exported |
| First milestone | [M3](ROADMAP.md) | M5 | M6 |

Continuity connects the three spaces rather than belonging to one. The remote view in M3 shows sessions, plans and notes of the awake host through the same panes, and an edited note is saved on that host. M5 adds notes that stay usable offline. M6 moves tasks.

The interface always names which of the three promises it means. A bare "Synced" label is not allowed. None of them moves a running process. Hosted machines do not either, since stopping a [GitHub Codespace](https://docs.github.com/en/codespaces/about-codespaces/understanding-the-codespace-lifecycle) also stops its processes and keeps only saved files.

## Remote view

### Loading and catching up

1. The device connects, proves its identity and agrees on a protocol version.
2. It asks for one view, such as the project list, a session, a plan, a note or the Inbox. The host checks what this device may see and returns the current rows.
3. The host then sends each of those rows again when it changes.
4. Every object carries a version, and the device applies a change only when it is newer than what it holds. Duplicates do no harm, and a long list can load in pages without holding a database read open.
5. After a disconnect the device loads the view again.

Reloading is the simplest rule that is always right, so it comes first. [E10](IMPLEMENTATION_PLAN.md#first-in-m3) measures it over a slow connection. If it is too slow, the host keeps numbered changes for a while and a returning device names the last number it saw. That number stops being valid after a restore or a change in the device's rights, and then the device reloads after all.

Terminals use their own stream. The host sends the current screen, then live output with offsets. A device that falls behind gets a fresh screen instead of the missed bytes, so a slow phone never slows an agent.

### Commands from another device

- **Offline commands do not queue.** The draft stays on the device and the user sends it after reconnecting. A stored command could run hours later against different code.
- **Lost acknowledgement.** Anything a command creates carries an ID that the device chose, so the device asks whether that ID exists. If it does, it shows the result. If not, nothing happened and the user may send again. Approve and stop carry the version the user saw, so a late copy is refused. A new connection from the same device first closes the old one and discards its unread frames.
- **Two devices answer at once.** The first valid answer wins. The other receives `stale_version` and the current state.
- **Time.** The host's clock decides expiry. Device clocks are for display.

## When something goes away

| Event | On the host | On the other device | Recovery |
|---|---|---|---|
| Client closes or crashes | Work continues | | Reload |
| Network drops | Work continues | Last known state and time. Drafts stay editable, and from M5 local notes too. | Reload |
| Host sleeps | Everything pauses. Provider connections may break. | "Unreachable since 14:02", never "running" | Recheck permissions and approvals before accepting anything, then compare sessions with their processes |
| Paradox crashes on the host | [Agents that the helper keeps](TECH_STACK.md#staying-alive--closed-windows-first-crashes-second) go on. Others end. | Unreachable until the app is open again | [Settle effects by repeat class](DATABASE.md#transactions-and-the-effect-outbox). Old approvals expire. |
| Host reboots | All processes end | Same | Mark sessions ended and offer native resume |
| Host restored from a backup | No active permissions, no known devices | Cached views discarded | Pair again |
| Host lost for good | | Cached views stay readable. Synchronized notes are intact. | Enroll a new host, then import a backup or checkpoint |
| Device revoked | Streams close, then the [revocation sequence](SECURITY.md#scope-authority-and-revocation) runs | The app clears cached live views. Content already seen cannot be recalled. | Pair again with a new key |

Offer "Keep this Mac awake while agents run" as an opt-in. macOS supports an idle-sleep assertion tied to a process, documented in `caffeinate(8)`. Test closed-lid behavior before promising anything about it.

## Devices, pairing and revocation

**Identity.** Each installation creates its own key pair and keeps the private key in the operating system's credential store. The host stores the fingerprint, name, scopes and expiry. To connect, the device signs a fresh challenge that includes the host ID and protocol version, so a captured answer is useless elsewhere.

**Pairing.** The owner starts it on the host. Both screens show the same short phrase. The owner picks projects and actions. An unfinished pairing expires after ten minutes. A new device starts view-only. Sending messages, answering approvals, typing in a terminal, integrating and managing devices are separate switches.

**First transport.** The desktop app on the second computer runs the system SSH client with one fixed command. That command joins its standard streams to a private socket, which the host opens only while the owner has remote access turned on. No network port opens. M3 supports only the owner's own trusted computers. Limited devices wait for M5, after one isolation profile has qualified, which is the order the [security plan](SECURITY.md#operational-gates-and-incident-handling) sets.

| SSH setup | What the device can really do | Use |
|---|---|---|
| An existing login to the same account | Anything that account can do, whatever Paradox displays | The owner's own trusted computers, from M3. Paradox's switches prevent mistakes here. They are not a security boundary. |
| A dedicated key with a [forced command and `restrict`](https://man.openbsd.org/sshd#AUTHORIZED_KEYS_FILE_FORMAT) | Only the bridge, which still applies the device's scopes | Devices that should be limited, from M5 |

Forwarding the socket cannot create a limited device. OpenSSH allows or refuses [Unix-socket forwarding as a whole](https://man.openbsd.org/sshd_config#AllowStreamLocalForwarding), and its `permitopen` restriction covers TCP destinations only. A key with forwarding could reach any socket the account can open. Paradox shows the exact line to add and never edits SSH configuration or enables remote login itself.

**Revocation.** The old key fails at the first message, and open streams close. Paradox also tells the owner to remove the matching SSH key, because it cannot revoke a system login.

**Accounts.** Optional and late. An account may help a device find a host or receive a push. It never authorizes anything. The host keeps its own list of device keys, so local and SSH use continue when the account service is down.

## Synchronized data

Every replicated object has either one writing host or a merge rule. Anything with neither stays home.

| Data | Rule | On conflict |
|---|---|---|
| Note text | Three-way merge from the last shared revision, the method of [`git merge-file`](https://git-scm.com/docs/git-merge-file) | Overlapping edits keep both versions and open a conflict |
| Moves and renames | Follow the note ID | One name wins by a fixed order. The other becomes an alias and is listed for review. |
| Deletions | Tombstone | An edit made elsewhere survives, labeled as deleted on the other device |
| Canvases | Merge by node and connector ID | The same node changed twice keeps both canvases |
| Attachments | Identified by digest | Keep both, named by device |
| Decisions and claims | Add or supersede, never overwrite | Both stay and are marked disputed. A claim arrives as "verified elsewhere". |
| Sharing rules | **Restrictions travel, permissions do not** | The narrower rule wins |
| Session history and check results | Written by the owning host, copied read-only | Cannot occur |
| Drafts | Copied read-only as "Draft on MacBook" | Never merged |
| Layouts and preferences | Per device. The user may copy them. | Never overwritten |

Never replicated: commands, approvals, grants, leases, reservations, process state, terminal content, credentials, search indexes and embeddings.

### Change records

1. Each installation has a replica ID and a counter. A change names its replica and counter, the object, its parent revisions and the new digest.
2. Two peers exchange the highest counter they hold from every replica, then send only what is missing, then the content.
3. The receiver verifies digests and scope and stores the changes. It writes notes through the [normal save protocol](DATABASE.md#notes-files-and-database-together), so an external edit on that machine is protected too.
4. A merge creates a revision with two parents. Applying a change twice does nothing.
5. The first version uses one hub, the owner's main host. The record format lets any two peers exchange, so a later relay can carry the same records encrypted.
6. Tombstones stay until every active replica has seen them, for up to 180 days. A replica that returns after that cannot push first. It compares full file lists and the user reviews the difference.

### Alternatives considered

| Option | Why not |
|---|---|
| Replicate `state.db` | It holds grants, approvals and leases that are valid on one host only. [`sqlite3_rsync`](https://sqlite.org/rsync.html) turns the replica into a copy of the origin, which suits a backup and would overwrite local work. |
| Keep the data root in a cloud folder | [Unsafe for a live WAL database](https://sqlite.org/howtocorrupt.html) |
| CRDT for notes | Other editors rewrite whole files, so no edit history exists to merge. For concurrent writes to one value, Automerge [picks an arbitrary but consistent winner](https://automerge.org/docs/reference/documents/conflicts/) and keeps the rest available, so someone still has to review. Revisit if two people must type in one note at once. |
| CRDT for commands | Convergence is not permission. Two approvals must produce one effect, and that needs one authority. |
| Last writer wins | Obsidian [uses it for canvases and other non-Markdown files](https://help.obsidian.md/sync/troubleshoot), so one side's edit disappears |

Obsidian's help is a useful warning about automatic merging too. It merges Markdown by default, says duplicated text can result, and describes a case in which the remote version replaces a note just created locally. Paradox merges only edits that do not overlap and shows everything else.

## Execution transfer

This moves a task, not a process.

1. The user chooses "Continue on another host" and sees what will move and what will not.
2. The source stops dispatch, finishes or interrupts the turn, and confirms its processes exited. If it cannot confirm, it offers only a separate copy on a new branch.
3. It builds a checkpoint. Committed work and chosen dirty files travel as a [Git bundle](https://git-scm.com/docs/git-bundle), with the plan and criteria versions, an editable summary, note references, pending checks, a toolchain description, digests and a list of omissions.
4. The target checks the repository, base commit, disk, tools and provider sign-in, and asks for its own grants.
5. It imports into a new worktree and compares the tree digest.
6. It records acceptance and starts a new session. Earlier check results appear as history, because the environment differs.
7. The source marks the task transferred and gives up ownership.

A checkpoint never contains credentials, approvals, grants, native sessions, running processes, ignored files or detected secrets.

If the final acknowledgement is lost, the source shows "may have started on Studio" and does not restart the task. Over a broken connection neither machine can be sure what the other did, so the design makes a duplicate harmless instead. Each side works on its own branch and cannot integrate the other's. An unreachable source is never taken over. Its last exported checkpoint can continue as a copy.

## Notifications

- The desktop app raises system notifications while it or its menu bar item is running.
- Reaching a closed browser or phone needs a push service and a [service worker](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), so it waits for a gateway in M6.
- Default text reveals nothing: "An agent needs a decision." Project names are opt-in.
- A notification is a hint. Opening it loads current state, and a request already answered says so. Resolving it on one device clears it on the others.

## Browser and mobile

Start with a responsive web client over secure WebSocket. It has no privileged bridge and no local files. Its first scope is reading status, diffs and results and answering approvals. Terminal input comes later, if at all. Suspended tabs lose their connection and reload when they return. Cached content always shows its time. Consider a native app only if background delivery or offline notes become the main mobile need.

## Always-on hosts

An always-on machine is one more host, paired the same way. It needs the host module to run without the app, which is why that module [never imports Electron](TECH_STACK.md#host--a-module-that-could-leave-the-app). The owner's own server comes before any hosted service. Hosted environments bring limits of their own. A Codespace by default [stops after 30 idle minutes](https://docs.github.com/en/codespaces/about-codespaces/understanding-the-codespace-lifecycle) and has to be restarted within 12 hours even while in use.

## Evidence before each release

| Milestone | Test | Pass |
|---|---|---|
| M3 | Drop, delay and duplicate frames across 1,000 reconnects | Final view equals a fresh snapshot. No command runs twice. |
| M3 | Sleep the host with an approval pending, then answer from two devices | One effect at most. The stale answer is refused. |
| M3 | Revoke a device in the middle of a stream | No later frame arrives |
| M5 | Random offline and external edits on three replicas | All converge, every text survives, no deleted note returns, every restriction holds |
| M6 | Kill either host at each transfer step | At most one owner. All work remains on a branch. |

## What would change this design

- E10 shows SSH setup is too hard for the first user. Then test a paired listener on the local network.
- People mainly want notes on a second device. Then move note replication ahead of the browser client.
- E16 produces frequent false conflicts. Then try block-level merging before a CRDT.
