# Paradox

**Say what you want done. AI agents do the work, and you decide what stays.**

Paradox is going to be a free Mac app for working with AI coding agents such as Claude Code and Codex. You talk to one orchestrator. It splits the work, starts the agents, and only comes to you with things you have to decide.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/browser.webp">
  <img src="docs/images/pointing.webp" alt="Pointing at a heading on a web page, writing “Make this bigger”, and keeping the result">
</picture>

*Point at a part of the page, say what you want, keep it or don't. The agents in this clip are scripted, and their work is shown five times faster.*

> **This is a design prototype, not a finished app.** You can click through everything, but the projects are invented and scripts play the agents. Only the built-in browser is real. It does not run Claude Code or Codex yet. There is nothing to download.

## Try it

You need a Mac and [Node.js](https://nodejs.org) 22.12 or newer. Without a Mac, use `npm run dev` instead of `npm start` to see almost everything in your browser.

```sh
git clone https://github.com/Paradoxicaly/Paradox.git
cd Paradox/prototype
npm install
npm start
```

Choose a look, then click “Show me how it works”. The tour takes about two minutes. [More things to try](prototype/README.md)

![The first start: Alexander the Great, Qin Shi Huang, Julius Caesar and Genghis Khan as four looks to pick from](docs/images/rulers.webp)

## Help build it

Paradox is at the very beginning, so this is the best time to shape it. Pick something:

- **[Try it for five minutes](https://github.com/Paradoxicaly/Paradox/issues/1)** and say where you got stuck. No code needed.
- **[Suggest the next ruler](https://github.com/Paradoxicaly/Paradox/issues/10)** for the looks above.
- **[Take a good first issue](https://github.com/Paradoxicaly/Paradox/contribute).** Each one says where to look and when it is done.
- **[Read how to contribute](CONTRIBUTING.md)** for the rest.

## The idea

- **One place to ask.** Several projects can be worked on at the same time, from one conversation.
- **One inbox.** Questions, permissions and finished work wait there until you have time.
- **See it, don't read it.** A changed web page is shown as a page, before and after. The code is one click away.
- **Point instead of describing.** Open a page in the built-in browser, click the part you mean and say what should change.
- **Your own accounts.** The plan is to sign in with the Claude Code or Codex plan you already have, without an API key.
- **Your Mac first.** Projects, notes and history stay on your computer.

## What is in here

| Folder | What it is |
|---|---|
| [`prototype/`](prototype/README.md) | The app's design, working on invented data |
| [`docs/`](docs/README.md) | The plan: [vision](docs/VISION.md), [interface](docs/UI_UX.md), [architecture](docs/ARCHITECTURE.md), [security](docs/SECURITY.md), [roadmap](docs/ROADMAP.md) |
| `experiments/` | Small measured trials behind the technical choices: terminals, diffs, notes, worktrees, providers |

## License

[Apache License 2.0](LICENSE). Pictures, fonts and copied code by others keep their own terms: [what comes from elsewhere](THIRD_PARTY.md).

Paradox is an independent project. It is not connected with Anthropic, OpenAI or any company that is called Paradox.
