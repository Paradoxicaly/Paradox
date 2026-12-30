# Experiment 1 · worktree lifecycle and recovery

Run: Apple M3 Max, macOS 26.6.2 (Darwin 25.6), Node 26.15.0, Git 2.55.0, APFS. Repeat with `cd experiments/repos/worktrees && npm run measure` (about 7 min; tests, mutation proof, timings; raw JSON in `results/`).

## Answer

**Keep removal and recovery experimental.** All 23 original tests passed. Seven named mutations failed their matching tests, but two also disable Git's own check, two use the same unique-commit check, and the branch case changes `-d` to `-D`. The original detached test looked up a missing SHA.

In separate Git 2.55 probes, `remove()` returned no risks and deleted edits under `assume-unchanged` and `skip-worktree`, an ignored symlink and an ignored draft under `secrets/build/`. A failed create on an existing same-tip branch left a journal. Recovery deleted that branch and a new draft in the reused directory. A journal records intent. It cannot establish ownership.

Recovery also unlinked a 15-second-old `index.lock` still open for writing by a Node process. Copying a listed, ignored file to a branch with a dangling symlink at the destination created the link's target.

Measured, not assumed:
- `git worktree remove` **deletes without complaint** a worktree holding ignored-but-important files (`.env`, `secrets/`), commits on a detached HEAD, a branch commit when you also delete the branch, or a running process's folder. It refuses only tracked/untracked changes and locks.
- Stashes are **not** lost by removal: `refs/stash` is shared by all worktrees (applied back in the main checkout in a test).
- A killed `git worktree add` can leave a partial checkout locked `initializing` and a new branch. Recovery with the simulated journal passed the five timed trials. The test never checked `index.lock`.
- Hostile repositories: `core.fsmonitor=false` + `core.hooksPath=/dev/null` is **not enough**. Filters still run. See the table.

## Situations (git alone / Paradox / recovery passed)

| Situation | What Git does by itself | What Paradox does | Pass |
|---|---|---|---|
| Create from new branch, existing branch, commit | Works. Refuses a branch checked out elsewhere. | Journal, `add`, copy includes. Never `--force`. | yes |
| `.worktreeinclude` | Nothing | `ls-files -o -i --exclude-from=.worktreeinclude`, then `check-ignore --no-index`. Listed and ignored sources copied. Tracked, unignored, unlisted, negated and symlink sources skipped in the fixture. Existing destinations are checked with `existsSync`, which follows links. | partial |
| `add` killed (SIGKILL, process group) at 3/20/50/120/300 ms, 3,000 files | At 3 ms nothing remained. At 20 ms and later the folder, lock and branch remained. | Recovery removed the folder, admin dir and same-tip branch. Retry and `fsck` passed. | yes |
| `add` gets SIGTERM | Removes folder and admin dir, **leaves the new branch** | No journal in this test. Only the worktree count was checked after recovery. | partial |
| Leftover `index.lock` (main, inside a worktree) | Every index write fails; never cleared | Delete only if older than 10 s and no `git` process has its cwd in the repo or a worktree (kept while a live `git` runs) | yes |
| Ten creates at once, 3 rounds | 0 failures plain; same branch name from 10 callers: 1 wins | `create()` retries `*.lock` errors; 0 failures | yes |
| Folder deleted by hand | Listed `prunable`; uncommitted and ignored files gone | Re-add from the branch; warns what could not come back | yes |
| Folder moved by hand | Works inside; old path listed `prunable` | Find by `.git` file, `worktree repair <path>`; dirty file kept | yes |
| Main repository moved | Every worktree: "not a git repository" | `worktree repair <each path>` from the new place | yes |
| Branch checked out elsewhere | `add`, `checkout`, `switch` refuse | surfaced, no `--force` | yes |
| Branch renamed | All worktrees follow | inspect shows new name | yes |
| Branch deleted with `branch -D` | Refused. But `update-ref -d` succeeds and leaves an unborn branch, all files "staged" | `remove` refuses (`branch-missing`); `recover()` recreates it from the worktree's HEAD reflog | yes |
| Locked worktree | `remove` refuses, `prune` keeps it, `remove -f -f` deletes | refuses; recover leaves it | yes |
| Remove: edited tracked / untracked file | Git refuses | refuses (and Git's own check stays on) | yes |
| Remove: new `.env`, `secrets/` (ignored) | **Removes silently** | refuses: ignored file absent from main checkout or different from it (`node_modules` etc. are disposable) | yes |
| Remove: detached HEAD commits | **Removes silently** (objects stay until gc) | refuses if no branch, tag or remote has them | yes |
| Remove + delete branch with unique commits | Plain removal keeps the branch. The mutation forces branch deletion. | refuses | yes |
| Remove with a process inside | **Removes silently** | refuses (`lsof -d cwd`) | yes |
| Stash made in the worktree | Survives | note only | yes |

## Hostile repository: which Git command runs which program

Repo config names fsmonitor, clean/smudge/process filters, textconv, `diff.external`, a diff driver, `gpg.program`, and five hooks. Cell = programs that ran. Full table: `results/hostile-matrix.json`.

| Command | No options | `core.fsmonitor=false`, `core.hooksPath=/dev/null` | + each `filter.*` overridden | Separate git dir |
|---|---|---|---|---|
| `status --porcelain=v2` | fsmonitor, clean, process filter, post-index-change hook | clean, process filter | none | none |
| `diff --raw`, `diff-files`, `diff-index`, `ls-files -o -m` | fsmonitor, clean, process | clean, process | none | none |
| `diff` (patch) | fsmonitor, clean, process, smudge, diff driver and external | all but fsmonitor | still diff driver and external | none |
| `diff --no-ext-diff --no-textconv` | fsmonitor, filters | filters | none | none |
| `log -p` | textconv | textconv | textconv (needs `--no-textconv --no-ext-diff`) | none |
| snapshot (`read-tree`, `add -A`, `write-tree`, own index) | fsmonitor, filters, hook | filters | none | none |
| `update-ref` | reference-transaction hook | none | none | n/a |
| `commit` | hooks, gpg, filters, fsmonitor | gpg, filters | filters off, `commit.gpgsign=false`: none | n/a |
| `worktree add -b` | post-checkout, post-index-change, reference-transaction, smudge, process, fsmonitor | smudge, process | none | n/a |
| `worktree list`, `rev-parse HEAD` | none | none | none | none |

The fixture used `-c core.fsmonitor=false -c core.hooksPath=/dev/null`, plus for every name found by `git config -z --get-regexp '^filter\..*\.(clean|smudge|process)$'` the overrides `-c filter.N.clean=cat -c filter.N.smudge=cat -c filter.N.process= -c filter.N.required=false` (an empty `process` disables it and `diff.external=` breaks the command, so use the flags). Patch diffs need `--no-ext-diff --no-textconv`.

**Scope matters.** Separate metadata ran no markers on the flat read fixtures. The tests mostly check marker files, with no comparison of returned changes. The matrix omits `commit-tree`. In a local initialized submodule with a same-size edit, both `safeGit` status and separate metadata ran the child clean filter. `--ignore-submodules=all` suppressed that marker and hid the child change. Also, `makeSafeGitDir` copied the main index for a linked worktree and reported its staged edit as unstaged. Skip submodules in browse mode and select the checkout’s own index.

## Numbers (3 reps; median / p95 ms; noisy, other work was running)

| Repo | `worktree add` | ready, only `.env` copied | `inspect` (clean) | `remove` | ready + 20,000-file `node_modules` |
|---|---|---|---|---|---|
| 5,000 files | 578 / 654 | 630 / 711 | 353 | 758 | 3,361 |
| 25,000 files | 2,933 / 6,016 | 2,996 / 6,175 | 364 | 2,034 / 2,196 | 6,354 |

`.worktreeinclude` scan 36-47 ms. Ten parallel creates (5,000 files): 2.7 s total (single: 0.63 s). The 25,000-file p95 is one slow rep: the spread is wide.

For 20,000 dependency files of 2 KB, median `cp -R` took 5.6–6.1 s, `cp -cR` took 3.4–4.5 s and Node per-file cloning took 2.5–3.2 s. Comparing the two `cp` modes gives 20% and 45% less time. The two volume-wide `df` deltas were 77% and 65% smaller. Copy exit status and the specific cost of file creation were never checked.

## Method and limits

The fixture isolated global and system Git config. The pass column summarizes scenarios. Only some individual observations have assertions. With three reps p95 is the largest observation.

The original suite omitted submodules, sparse checkout, other volumes, Windows, upstream and GC races and non-Git lock holders. Ignored writes and commits can still race removal. Process checks see working directories only. Disabling LFS filters can cause false dirty reports.
