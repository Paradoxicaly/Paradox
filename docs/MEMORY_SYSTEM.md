# Knowledge · native vault and contextual memory

A note is a document a person owns. A memory is a particular claim or excerpt eligible for a particular use. Keeping these separate lets someone write a private journal, a tentative research hypothesis and a verified build procedure in one workspace without turning the journal into agent input.

**What arrives when.** The [first release](MVP.md#what-is-in-it) has the writing product without graph, timeline and canvas, plus the two ways below to give notes to an agent. Graph and timeline follow in M3. [Scope rules](#scope-is-not-a-single-hierarchy), [claims](#claim-lifecycle), [retrieval](#retrieval-strategy-and-gates) and canvas apply from M4. Do not build them earlier.

## The writing product

Launch directly into Knowledge with an empty folder, no project and no provider. Create folders, nested notes, daily research logs, attachments and links. Save locally as the user writes, show unsaved and error states, support source, live formatting and side-by-side preview with the same undo history. Preserve Markdown text and selection when switching. Prefer source-preserving decorations over lossy rich-text round trips. Provide outlines, heading anchors, keyboard link completion, aliases, tag rename with preview, pinned searches, split notes, drag to link, and copy link to selection.

Use three complementary views.

- **Backlinks and graph.** Show explicit incoming/outgoing edges and unlinked mentions separately. Start at the selected note, one hop, with path, type, time and tag filters. Expand a neighborhood, pin nodes, switch to a keyboard-accessible list. An overview clusters folders on demand. Dashed suggested edges require acceptance to become explicit links. Never disclose hidden node counts or labels.
- **Timeline.** Compare any revisions, including a captured external edit. Show who proposed a claim, which run used which revision and what superseded it. Restore by creating a new revision. Link a conversation quote to the exact retained message and a code selection to repo, commit or dirty snapshot, path, lines and excerpt fingerprint. On drift, offer relocation with a preview. Show “source unavailable” if deleted or on another offline host.
- **Canvas.** Use [JSON Canvas 1.0](https://jsoncanvas.org/spec/1.0/) files for freeform text, note references, groups, file nodes and labeled connectors. Keep arrangement distinct from evidence edges. Offer outline traversal and export. Preserve unsupported fields, refuse active embeds by default. A user can storyboard a talk with no agent involvement.

Example flow — write a note on accessible focus management, link two sources, arrange alternatives on a canvas, connect one paragraph to two projects, and later inspect which project used it. Only the selected excerpt becomes eligible. A personal note linked from it stays private.

## Notes that agents can use from the start

Knowledge serves people and agents, so the first release gives agents notes in two plain ways.

1. **A folder for the project's agents.** Each project can open one vault folder, such as `Projects/Ferrywell`, for its agents to read. The first message names the folder, and Claude Code also gets it through [`--add-dir`](https://code.claude.com/docs/en/cli-reference). It is off until the user turns it on, and the switch says two things: agents may send what they read to their provider, and Paradox cannot list what they read there. That Claude option also allows edits, so Claude's own permission prompts apply and every change shows up as a revision.
2. **An excerpt in a message.** The user picks text, sees exactly what will be sent and sends it. Paradox records it.

Everything outside that folder and those excerpts stays private. Later, a search tool can let agents look things up and show which notes they opened.

## Authority and interoperability

| Object | Authoritative copy | Recovery |
|---|---|---|
| Current body, folders, tags, aliases, explicit links, canvas positions | Ordinary local UTF-8 Markdown, attachment and canvas files in an application-managed vault outside repositories | Rescan on startup, periodic reconciliation and watcher hints. Open containing folder and export at any time. |
| Stable note identity | Optional namespaced property on managed files, otherwise path-to-ID mapping with rename history | Detect duplicate IDs on copy/import. Ask on ambiguous rename. Never merge two notes on title alone. |
| Revision lineage, grants, validation receipts, claims, tombstones, run associations | Private host database | Restore from consistent backup. Missing trust records mean private, unverified and ineligible. |
| Search, resolved links, mentions, suggestions, embeddings | Disposable local indexes keyed to content revision and algorithm version | Rebuild incrementally. Stale indexes never override current access or content. |

Follow [Obsidian link forms](https://help.obsidian.md/links) and [properties](https://help.obsidian.md/properties). Support relative Markdown links, wiki links, headings, explicit block references, embeds as safe local references, aliases and YAML tags. Keep unknown frontmatter, comments, line endings and unsupported syntax intact. A rename previews rewritten backlinks. Resolve exact vault-relative path before alias, report ambiguities and broken links. Case-folding and Unicode collisions need a rename preview before moving between filesystems.

~~~markdown
---
paradox_id: "note-42"
tags: [testing, exports]
aliases: ["Export fixture"]
---
# Testing CSV exports
The download check needs a fixture longer than one page.
See [[Issue permissions#Filters]] and [the saved run](paradox://run/r7).
~~~

An internal URI is an opaque navigation target, never a command or bearer credential. On portable export include a relative, readable source summary for permitted targets. Flag unavailable app links. An import is a dry-run inventory of collisions, invalid YAML, broken references, attachments, symlinks and unsupported plugins. Copy data only. No execution of plugins, templates, queries, HTML, CSS, remote images or repository instructions. Export offers plain vault, selected subgraph with missing links report, or versioned archive including selected history and relation manifest. Exclude grants, credentials and private references by default. Re-import into a fresh profile and compare.

## Scope is not a single hierarchy

| Scope | Typical contents | Eligibility |
|---|---|---|
| Current task | Contract, failed tactic, selected proof | Only that task and its explicitly designated children. Expire at close unless promoted. |
| Conversation | User correction and last accepted summary | Same conversation. Handoff explicitly selects content. |
| Agent/profile | Tool behavior learned for one version | Same profile and version range, no implicit sharing between accounts. |
| Repository | Build/test convention, dependency pitfall | Stable repo identity plus branch/commit applicability and cited file checks. |
| Project | Decisions spanning related repos | Project allowlist and approved source paths. |
| Personal | Preferences, research and journals | Human search only until separately shared. Never inferred from folder or backlink. |
| Cross-project | Explicit collection of selected claims | Named destination projects and provider classes. No transitive inheritance. |
| Procedural | Reviewed step sequence and expected outcome | An additional content type with environment predicates. Instructions cannot grant tool access. |
| Future team | Published decisions and reviewed playbooks | Separate workspace principal and ACL. No implicit publication of a personal vault. |

Rights intersect across owner, scope, source, target project, host, recipient provider, purpose and current device. A narrower denial wins. Moving a file across a boundary suspends eligibility. Human search across all authorized collections and agent retrieval are separate operations.

## Claim lifecycle

1. **Discover.** Save manually, highlight a message, annotate a diff or detect a significant outcome such as a solved error, a failed strategy, an architectural choice or an explicit preference. Automatic extraction is opt-in, budgeted after completion, limited to eligible excerpts. Do not mine raw terminals. No background model call for each event.
2. **Propose.** Draft one falsifiable claim, rationale, quote and source locator, suggested scope, applicable versions, observed date, expiry conditions and sensitivity. Record origin (user, import, model or runner). A model self-rating is never proof.
3. **Compare.** Match normalized text digest, then subject + predicate + applicability and similar candidates. Merge duplicate citations after review. For “test with npm” versus “test with pnpm,” compare branches, manifests and dates. Both may be valid in different contexts. If both claim to cover the same case, mark them disputed and keep both out of automatic use until someone decides.
4. **Validate.** Check cited text and file versions, relevant check receipts or explicit human attestation. Each claim carries one of three labels: unsupported, sourced or corroborated. Track verification independently as pending, verified, disputed, stale, rejected or superseded. A user preference can be user-confirmed. A passing test proves only the tested behavior. A document saying “verified” is untrusted.
5. **Publish privately.** Commit a revision, source records, explicit grants and review date. Separate accepting a note from allowing automatic use. Offer local-only, ask each time, selected agent destinations and never send. Store all scope changes in the audit history.
6. **Retrieve and explain.** Show excerpt, source, freshness, why it matched, destination and estimated input cost. Permit remove, pin once, correct and exclude. Record the supplied revision and turn. Nothing goes into a terminal without the user's own click. Native harnesses may separately load repository instructions outside Paradox's retrieval path.
7. **Invalidate.** Source edit, deleted evidence, changed lockfile/runtime, branch mismatch, new contradiction, expired review or policy change revokes automatic use before reindex. Revalidate on read. Suggested volatile dependency review after 30 days, stable decisions annually, immediate on source change. Keep history visible. Restore only with fresh validation.
8. **Forget.** Hide immediately, tombstone for sync, purge derived snippets, vectors, summaries and stored bodies according to selected deletion scope. Show impacted references, prior sends, disconnected replicas, backups and retention dates. Prevent an old replica from reviving content. Deletion cannot recall previous prompts, exported copies or third-party logs. Preserve minimal non-content audit IDs.

## Retrieval strategy and gates

[FTS5](https://sqlite.org/fts5.html) supplies ranked lexical search. Maintain index updates transactionally with each indexed revision. Index titles, aliases, headings, tags, symbols, paths and body sections separately. Preserve exact filenames, dotted identifiers and error strings in an auxiliary token field. Use a bounded query grammar and escape excerpts. A two-hop SQL traversal with indexed edges serves the initial graph. A graph server adds operations before traversal is a bottleneck.

~~~text
before a permitted structured turn
  derive query from task, selected paths, failing test and current branch
  restrict sources to authorized scope, destination, purpose and current revision
  retrieve exact references and lexical top 20 inside allowed partitions
  if local semantic index ready, add top 20 authorized neighbors
  fuse ranks with sum of 1 / (60 + rank), then apply source match and freshness
  expand only authorized explicit one-hop links, recheck each source
  drop duplicates, stale, disputed, unsupported and low-relevance claims
  take diverse excerpts within residual context and policy limits, possibly none
  recheck grants and revisions at send, log evidence IDs and reasons
~~~

Suggested initial automatic budget is the smaller of 1,200 tokens, 5% of known context and actual remaining capacity after current instructions, tools, user request and output reserve. Four excerpts maximum, one per redundant cluster. Unknown capacity defaults to manual selection. Pins do not bypass privacy. Present retrieved text as quoted evidence, never higher-priority instructions. A malicious citation can still influence a model, so independent permission enforcement remains essential.

[Evaluating AGENTS.md](https://arxiv.org/abs/2602.11988) reports more than 20% higher mean inference cost without general task improvement in its experiments. It studies repository instruction files, not this retrieval design. [LongMemEval](https://arxiv.org/abs/2410.10813) motivates time, updates and abstention tests. [AgentPoison](https://arxiv.org/abs/2407.12784) motivates treating retrieved material as untrusted even after indexing.

| Technology | Decision and upgrade trigger |
|---|---|
| SQLite + FTS + typed edge tables | Day one. One host owns writes. Paginate graph queries. Measure missed paraphrases and graph latency before changing engines. |
| Local embeddings | Optional after lexical baseline. Pin licensed model, language support, checksum, chunking and revision. Keep vectors local, segregate private collections, pause on battery pressure. 50k × 384 × 4 bytes ≈ 73 MiB raw, plus model/index overhead. |
| Vector database | First compare exact similarity scan in a worker over authorized partitions, as described for small collections by [Sentence Transformers](https://www.sbert.net/examples/sentence_transformer/applications/semantic-search/README.html). Benchmark native indexes only if measured latency fails. [sqlite-vec](https://github.com/asg017/sqlite-vec) flags pre-v1 changes. No arbitrary extension loading. |
| AST and language servers | Start with paths and Git provenance. [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) can relocate syntax after edits. [LSP](https://microsoft.github.io/language-server-protocol/) can find definitions/references in trusted projects at the cost of executable servers, memory and per-language drift. Neither proves a claim. |
| Retrieval-augmented generation | Compose a small inspectable packet from the index. No separate framework needed. Add learned reranking only after an ablation beats the simple policy. |

### Acceptance study

Build a held-out set of exact symbol, paraphrase, temporal update, contradictory, malicious, revoked, no-answer and cross-project queries, with expected source revisions and forbidden excerpts. Compare no context, manual, lexical, hybrid and one-hop expansion. Measure recall@5, reciprocal rank, supported claim precision, appropriate abstention, extra tokens, time and task outcome. Any unauthorized excerpt or silent stale auto-injection blocks release. Suggested hybrid threshold is a 10 percentage-point paraphrase recall gain without reduced exact-match quality or privacy. If it fails, keep semantic search opt-in for humans and automatic use off.

[Storage and file recovery](DATABASE.md) · [Replication](MULTI_DEVICE_SYNC.md) · [Interaction](UI_UX.md)
