# Database and local storage

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** A logical design. No schema or migration exists. Retention periods and sizes are starting proposals.

The first release needs one small database. Tables for later milestones are [listed at the end](#added-later), so that nothing has to be undone. They are not built early.

[Entity diagram](diagrams/runtime.md#database-relationships) · [Which copy is authoritative](MEMORY_SYSTEM.md#authority-and-interoperability) · [Security rules](SECURITY.md#integrity-backups-and-portability) · [Continuity](MULTI_DEVICE_SYNC.md)

## Ground rules

1. **One owner.** The host module inside the app owns a data root through an exclusive OS lock. One storage worker thread holds the only write connection and runs every checkpoint. Indexing and long reads run on other threads, because [`node:sqlite`](https://nodejs.org/api/sqlite.html) calls block the thread they run on.
2. **Local disk only.** Write-ahead logging [does not work over a network filesystem](https://sqlite.org/wal.html), so the host refuses a network or cloud-synced data root.
3. **One durability level.** Use WAL with `synchronous=FULL`, plus `fullfsync` on macOS. The macOS `fsync(2)` manual warns that a plain sync can lose or reorder writes on power failure, and SQLite [leaves the stronger flag off](https://sqlite.org/pragma.html#pragma_fullfsync). It cost about 4 ms per commit in [one probe](TECH_STACK.md#observed-in-small-probes). Commit a user decision or an intent immediately. Group streamed items into one transaction at a natural boundary or every 250 ms.
4. **Strict tables, foreign keys on.** Store times as UTC milliseconds.
5. **IDs come from whoever asks.** The window creates the ID of anything it wants made, as UUIDv7 text. Sending the same request twice finds the row already there, so a retry is harmless. [The standard](https://www.rfc-editor.org/rfc/rfc9562.html) forbids treating a UUID as a security capability, so knowing an ID never grants access.
6. **Rows carry a version.** Approve, stop, start and save name the version the user saw. If the row has moved on, the host refuses and returns the current one.
7. **Notices, not a log.** After each commit the host tells open windows which rows changed. A window that missed something reloads. There is no event journal.

## Files on disk

~~~text
<data root>/
  host.lock       held while the app runs
  state.db        authoritative state
  index.db        search text, links and tags. Safe to delete.
  files/          large output, attachments and text displaced by a save, named by SHA-256
  git/<repo>/     captured trees that borrow objects from the user's repository
  backups/        verified copies with manifests
<vault root>/     Markdown, canvases and attachments the user can open directly
~~~

Search lives in its own file, so deleting it is always a safe repair. SQLite [cannot commit atomically across attached files in WAL mode](https://sqlite.org/lang_attach.html) if the computer crashes, so nothing in `state.db` depends on `index.db`. Each indexed document names the revision it came from. When that differs from the current one, the reader sees "indexing".

Note text sits in database rows. SQLite measured [faster reads from the database than from separate files](https://sqlite.org/intern-v-extern-blob.html) for content under 100 KB.

## Logical schema

This is the first release, M1 and M2. M1 creates only the tables its slice uses.

### Work

| Table | Main columns | Constraints and indexes |
|---|---|---|
| `project` | name, settings, trusted, archived | |
| `repository` | project, path, first commit | Two clones never merge automatically |
| `checkout` | repository, path, kind, branch, base commit, setup state, state | Unique live path |
| `agent_config_review` | project, digest of the [files that can run commands](SECURITY.md#trusted-direct-sessions-and-unattended-execution), decision, time | Latest decision per digest |
| `session` | project, checkout, provider, interface, native session, title, state, last activity, last read tree, version | Unique (provider, native session) when known. Index (project, last activity) |
| `turn` | session, ordinal, native ID, requested and effective model, state, start and end snapshot | Unique (session, ordinal) |
| `item` | turn, ordinal, kind, text or file, native ID | Unique (turn, ordinal). Structured sessions only. |
| `approval` | session, connection, native request, what was asked, options, state, answered at | Unique (session, connection, native request) |
| `process` | owner, OS process ID, start identity, boot ID, last reported state, exit | One live process per owner |
| `draft` | target, text | Kept until sent or discarded |
| `layout` | project, panes, sizes | One per project and one for loose notes |
| `effect` | kind, repeat class, state, target, evidence | Index unsettled states |

The Inbox is a query over approvals, sessions, checks and plans. Only what the user has read is stored.

### Evidence

| Table | Main columns | Constraints and indexes |
|---|---|---|
| `snapshot` | repository, base commit, tree, exclusions, time | Unique (repository, base commit, tree) |
| `check_definition` | project, name, command, timeout, runs when a turn ends | Immutable per version |
| `check_run` | check version, checkout, tree before, tree after, exit status, counts of discovered, passed, failed and skipped tests, changed paths, output | Index (tree after, check) |
| `review_comment` | snapshot, path, side, lines, surrounding-text digest, body, state | Index (snapshot, path) |

### Plans

| Table | Main columns | Constraints and indexes |
|---|---|---|
| `plan` | project, goal, state, checkout, version | |
| `criterion` | plan, text, evidence wanted | |
| `task` | plan, ordinal, outcome, state, session, waits for | No self reference |
| `opinion` | plan, criterion, tree, verdict, reason, session | From a [second opinion](ENGINEERING_MANAGER.md#what-arrives-when). Never evidence. |

### Knowledge

| Table | Main columns | Constraints and indexes |
|---|---|---|
| `note` | vault, path, normalized path key, title, current revision, file digest, missing since | Unique (vault, path). Index path key for case and Unicode collisions. |
| `note_revision` | note, parent, text, digest, origin, time | Index (note, time) |
| `source_link` | note, target kind and ID, snapshot or commit, path, lines, excerpt digest | Indexed both ways, so evidence can list the notes that cite it |
| `disclosure` | session or turn, note revision, excerpt, destination, time | Append only |

`index.db` holds `index_state`, full-text tables for notes and sessions, a [trigram table](https://sqlite.org/fts5.html) for paths, identifiers and error strings, and `link_edge`, `tag`, `alias` and `heading`.

Three rules come from the [notes experiment](../experiments/notes/RESULTS.md):

- **Notes use the `unicode61` tokenizer with Chinese and Japanese characters split one by one**, and a prefix index for two and three characters. Without the split, only 12% of two-character Chinese searches found their note. A trigram table for notes would take 1.7 times the space and miss one- and two-character searches.
- **File watching is only a hint.** During a mass change the watcher reported between 52 and 89% of the files. Compare the folder with the index after every burst and at every start. Walking 10,000 notes took 47 ms.
- **Size and time do not prove that a file is unchanged.** A tool that restores the exact time hides an edit. Compare digests now and then, which took 0.2 seconds for 10,000 notes.

## Invariants

| # | Rule | Enforced by |
|---|---|---|
| I1 | One writer per data root | OS lock and a single write connection |
| I2 | One ID has one result | Primary key. The same ID with different content is refused. |
| I3 | A state change and the intent it causes commit together | One transaction |
| I4 | No action starts without a committed intent | Workers read only committed effects |
| I6 | An approval resolves once, for one exact request | Unique key and a version check. A request expires with the connection that raised it, so a late click does nothing. |
| I7 | **"Current" is computed, never stored** | No such column. Tree and check version are compared at read time. |
| I9 | Text the app replaces always survives | Save methods below |
| I11 | Raw terminal output and credentials that Paradox holds never reach a database, log, backup or export | Ingestion allowlist, and a planted secret in each store |

I11 has a limit that the interface must state. Codex conversations and check output are stored, because the product shows them. If an agent prints a secret there, it is in the database and in the backups. Deleting the session removes it from the live database at once and from backups as they rotate.

The missing numbers belong to [later milestones](#added-later).

## Transactions and the effect outbox

1. Check the request. In one short `BEGIN IMMEDIATE` transaction, compare the version, write the state and record the intent.
2. Commit, then answer. The answer means accepted, not done.
3. A worker marks the effect started, then acts.
4. A second transaction records the outcome.

| Crash point | On disk | Recovery |
|---|---|---|
| Before the first commit | Nothing | The window sends again with the same ID |
| After commit, before the effect starts | `intended` | Check again, then run it |
| After the start, before a result is saved | `started` | Look for evidence in the provider's history, the process list or Git. Without any, the effect becomes `unknown`. |
| After the outcome commits | `settled` | Nothing to do |

Every effect declares what a crash means for it.

| Repeat class | Examples | After a crash |
|---|---|---|
| Repeatable | Read Git status, rebuild the index | Run again |
| Comparable | Save a file, capture a snapshot, create a worktree at a planned path | Compare the target with the plan, then finish or repeat |
| Once only | Send a turn to Codex, start an agent, later push | Never repeat automatically. Settle from evidence or show "outcome unknown" and ask. |

An interrupted check shows as interrupted. The user runs it again.

## Notes: files and database together

Saving touches a file the user owns and a database the host owns, and no transaction covers both. Notes and project files need different methods, because agents run `git add -A` in one of them.

### Notes

1. The editor sends the text and the revision it started from.
2. One transaction stores the text as a pending revision, with the path and the digest it expects to find there.
3. The host writes and syncs a hidden temporary file beside the note, then swaps the two names atomically. macOS documents this as `renamex_np` with `RENAME_SWAP`.
4. It hashes the file that was swapped out. If that does not match the expected digest, another program wrote in between, so keep that text as an external revision and open a conflict. If it matches, set the file aside for a short time and hash it again before deleting it. An editor that still has the old file open could write to it after the swap, and that write would otherwise be lost.
5. A transaction makes the revision current. Only now does the interface say Saved.

Node does not expose the swap call. Without it, the host compares digests just before an ordinary rename and a small window remains in which another program's write could be lost. [First trials](../experiments/notes/RESULTS.md) lost text that way in 20 to 22% of deliberate collisions, and none with the swap. So plan for a small native helper. [E6](IMPLEMENTATION_PLAN.md#experiments) has to confirm it with a real one.

Files that are not valid UTF-8 open read-only, because a database text field would change their bytes.

### Project files

1. The editor sends the text and the digest it opened.
2. The host stores the new text and the text now on disk in `files/`, outside the repository.
3. It compares the digest again and writes in place. Permissions, hard links and the file's identity stay the same, and no temporary file can end up in a commit.
4. It reads the file back. A difference opens a comparison.

T3 Code and Orca [also write project files in place](research/reuse-evidence.md#how-they-treat-the-users-files). A short gap remains between step 3's comparison and its write.

### When the two disagree

| On disk | In the database | Action |
|---|---|---|
| New digest | Save unsettled | Make the revision current |
| Old digest | Save unsettled | Write again |
| Any other digest | Save unsettled | Keep both texts and open a conflict |
| Differs from the current revision | No save running | Import it as an external revision |
| File missing | Note present | Mark missing and keep revisions. A matching digest at a new path is a probable move. |
| Unknown file | No note | Create a note. Ask which is the original if its ID is already in use. |
| Whole vault missing | Notes present | Pause. An unmounted volume is never a mass deletion. |
| Vault present | `state.db` lost | Rebuild notes, links and tags from files. History and source links return only from a backup. |

## Snapshots and evidence

Capture dirty and untracked files through a private index and a separate object directory, with the user's objects as a [read-only alternate](https://git-scm.com/docs/git#Documentation/git.txt-GITALTERNATEOBJECTDIRECTORIES). A [probe](TECH_STACK.md#observed-in-small-probes) left the user's objects, refs and index untouched. T3 and Conductor [use private refs](COMPETITIVE_RESEARCH.md) inside the repository instead. That is simpler, and [`git push --mirror`](https://git-scm.com/docs/git-push#Documentation/git-push.txt---mirror) sends every ref, so captured uncommitted files could leave the machine.

- The user's repository may later prune the base commit. Copy the base content of changed files into the private object directory, so the diff stays readable.
- Honor ignore rules, leave out likely secrets, and list every exclusion with the snapshot.
- Capture only in trusted checkouts. Repository [clean filters](https://git-scm.com/docs/gitattributes) are commands and run during capture.

**Checks run in the session's own worktree**, where installed packages and ignored files already are. The host records the tree before and after.

| Trees | Meaning |
|---|---|
| Same before and after | The result counts for that tree and check version |
| Different | The result is kept as history, with the paths that changed |

Every result says that ignored files, such as installed packages and `.env`, are not covered. Separate checkouts arrive with combined branches in M3 and isolated work in M4, and need a declared setup command.

**Stay out of the agent's way.** Background Git commands set [`GIT_OPTIONAL_LOCKS=0`](https://git-scm.com/docs/git#Documentation/git.txt-GITOPTIONALLOCKS), so they do not hold the index lock while an agent commits. Diffs use plumbing commands, because T3 found that an ordinary `git diff` [rewrites the index even with that setting](https://github.com/pingdotgg/t3code/blob/v0.1.18/apps/server/src/vcs/GitVcsDriverCore.ts#L5187).

## Retention and size

The first release deletes nothing by itself. Settings show how much space each kind of data uses and offer to clear it. Automatic limits start in M3.

| Data | Proposed limit from M3 |
|---|---|
| Messages, turns, check results, disclosures | Until the user deletes them |
| Check output and large attachments | 30 days. The result row stays. |
| Note revisions | All, until the user sets a limit |
| Project file text displaced by a save | 30 days |
| Streaming fragments and terminal bytes | Never stored |

Clear `files/` by marking everything reachable from `state.db` and deleting the rest after seven days. Keep read transactions short, because an open reader [stops the log from resetting](https://sqlite.org/wal.html#avoiding_excessively_large_wal_files). Page large lists by key.

## Backup and restore

1. Pause the app's own vault writes.
2. Copy `state.db` with SQLite's [online backup](https://sqlite.org/backup.html). Copy vault files and referenced files with their digests. Resume writes.
3. Retry a file that changed during the copy once, then label the backup as mixed.
4. Open the copy, run integrity and foreign-key checks, compare digests, and only then give it its final name.

Take one before every migration and one a day, and keep the last seven. Never copy the live file directly, since that [can produce a corrupt copy](https://sqlite.org/howtocorrupt.html#_backup_or_restore_while_a_transaction_is_active). System backup tools may do exactly that, so restore from `backups/`.

A restore opens read-only and reports what it holds before anything else runs. Accepting it expires approvals, marks unsettled effects `unknown` and marks running sessions ended. Then the host compares worktrees, processes and vault files with the record. From M3 a restore also revokes devices and permissions.

The [portable export](PRODUCT_REQUIREMENTS.md#host-and-data) of M3 is separate. It holds the vault, chosen history and patches, made with [`VACUUM INTO`](https://sqlite.org/lang_vacuum.html#vacuuminto) so that deleted content is gone, then filtered.

## Migrations

1. Number them and move forward only, tracked in `user_version`.
2. Take the lock, back up, migrate, check foreign keys and invariants, then start.
3. On failure, restore the backup and open read-only.
4. An older app that meets a newer schema never writes. It offers a read-only export.
5. Change shape across two releases. Add and fill first, remove later.
6. Never migrate `index.db`. Raise its version and rebuild in the background.
7. Keep a fixture database from every released version and upgrade each one in CI.

## Added later

| From | Tables | Rule that comes with them |
|---|---|---|
| M3 | `device`: name, key fingerprint, last seen, revoked | A device sees only what it was given |
| M3 | `candidate`: branches combined and tested as one | |
| M3, only if [E10](IMPLEMENTATION_PLAN.md#first-in-m3) finds reloading too slow | `change`: numbered changes a remote window can catch up from | |
| M4 | `plan_version`, `grant`, `attempt`, `integration_decision` | I5: one live attempt per task, and a replaced worker cannot write |
| M4 | `budget`, `reservation`, `usage_record` | I8: reserved plus settled spending stays within the limit. An unknown amount is null, never zero. |
| M4 | `claim`, `share_rule` | I10: the index never grants access. A narrower denial wins. |
| M5 | `tombstone` and [change records](MULTI_DEVICE_SYNC.md#change-records) | I12: a deletion hides content at once and an older copy cannot undo it |

## Still to prove

E5 covers crash points, E6 external edits, E7 snapshot cost and staleness, and E8 commit latency under load. If the storage worker cannot hold the [interaction budgets](PERFORMANCE.md#initial-budgets-to-challenge) with full durability, relax streamed items first and leave decisions and intents alone.
