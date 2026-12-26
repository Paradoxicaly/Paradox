# Paradox

A developer closes the laptop between two tasks. The next time they open Paradox they can tell which agent needs them, inspect the exact change, see why a test no longer counts and send the next agent a short, corrected explanation. Their notes still work when every provider is offline.

## Three pillars, one body of work

| Space | Useful by itself | Natural bridge |
|---|---|---|
| **Workspace** | Run Codex and Claude Code across repositories, split a terminal beside a diff, return to the same arrangement. | Highlight a failing hunk and save the explanation in Knowledge. |
| **Intelligence** | Turn a brief into an editable plan and supervise its execution without keeping a conversation open. Planning can begin without a repo. Execution needs a target and a compatible runner. | Open a task at its worktree, inspect checks, promote a lesson. |
| **Knowledge** | Write, organize and search research, personal notes, canvases and documentation with no account, code or inference. | Cite a paragraph in a task. Follow a backlink to the run that discovered it. |

**Continuity connects them.** Work outlives the window, then follows its owner to a second computer, then between machines. All three spaces travel together.

**Where this goes.** T3 Code and Orca manage agents. Paradox is meant to hold the whole job around them: what was asked, what changed, what is proven and what was learned. Plans and notes are therefore equal to sessions and files from the start, and the manager earns independence on top of evidence the user has already learned to trust.

The first user is an experienced solo developer who already pays for coding agents and works across multiple projects. Switching requires fewer interruptions and faster review in real work. A demo with many moving terminals is a weak proxy.

**Product test** — Can the user explain what happened, what is safe to do next and what will leave their machine, without reading the whole transcript? Can they recover the work after leaving this product?

### Decisions from discovery

- Replace the agent-management portion of T3 Code and Orca first. Default to a project/thread rail, conversation and adjustable diff. Persist multi-pane layouts.
- macOS daily driver first, Windows and Linux next. No Paradox account required. Awake-host access precedes replication and hosted execution.
- Codex and Claude Code both matter on day one. Keep native subscription paths. Offer structured Claude through explicit separate billing where supported. *(Postponed by the decision below.)*
- Private application-managed Markdown from the beginning. People own the files. Knowledge grows into a complete independent workspace.
- Default manager permission covers one approved plan with bounded edits and tests inside isolation. Gate integration separately. Let trusted projects opt into a higher level later.

**Added by the owner on December 25, 2026, after reading the first plan.** Where these differ from the list above, these win.

- **Paradox is its own product.** It gets its own identity, architecture, design language and direction. Building from scratch, forking, reusing licensed components and mixing them are all open. [ADR 0002](decisions/0002-build-or-fork.md) recommends the mix.
- **The three pillars stay in every plan.** Workspace, Intelligence and Knowledge, with multi-device continuity connecting all three.
- **Exceptional design is a core requirement.** There is no ugly functional version to be fixed later. The owner approves the design through [interactive prototypes](DESIGN_PROTOTYPE.md) with realistic mock data before full implementation begins.
- **A light code editor and a preview belong to the first release.** Open files, make quick edits, review changes and see results without leaving. A full IDE can wait.
- **The Markdown knowledge editor is a separate, foundational requirement.**
- **Native Claude Code on the user's subscription comes first, beside Codex.** Separately billed Claude chat waits. A unified structured chat comes later, where officially supported.
- **Live tests run on the owner's accounts.** The owner signs in. Integration tests then use officially supported interfaces, with no additional API charges unless the owner approves them.

### What we will decline early

A full IDE with an extension ecosystem, a public remote shell service, unattended account-wide automation, provider credential sharing, speculative embedding of every file and migration of running processes. Each increases privilege or maintenance cost before proving the core workflow. The built-in editor stays light, and an open-in-editor action stays essential.

### Open development

Recommend Apache-2.0 for original application and self-hostable host, conditional on owner approval and dependency review. Keep local execution, vault format, export, protocol definitions and pairing interoperable and documented. Optional managed capacity can fund operations later. Publish a compatibility table, migration notes, reproducible fixtures and security contact before public beta. Do not copy branding or redistribute provider binaries by assumption. See [research](COMPETITIVE_RESEARCH.md) and [unresolved decisions](OPEN_QUESTIONS.md).
