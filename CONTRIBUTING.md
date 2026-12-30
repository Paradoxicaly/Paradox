# Help build Paradox

Paradox is at an early stage, so one good idea or one afternoon of work still changes where it goes. You don't have to be a programmer. Some of the most useful work right now is trying it and saying what confused you.

## Find something to do

- **[Good first issues](https://github.com/Paradoxicaly/Paradox/contribute)** are small and say where to look.
- **[No code needed](https://github.com/Paradoxicaly/Paradox/issues?q=is%3Aissue+is%3Aopen+label%3A%22no+code+needed%22)** covers testing, pictures, reading and listening.
- **[Help wanted](https://github.com/Paradoxicaly/Paradox/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22)** has the bigger ones.

Write a comment on an issue before you start, so that two people don't do the same work. For anything without an issue, please open one first. The design is still changing, and nobody should build something that is about to be removed.

## What is open for work

| Part | State |
|---|---|
| [`prototype/`](prototype/README.md) | Open. The whole design, working on invented data. |
| [`docs/`](docs/README.md) | Open. The plan, including what is [not decided yet](docs/OPEN_QUESTIONS.md). |
| `experiments/` | Open. Small measured trials behind the technical choices. |
| The real app | Not started. It begins when the design is approved, with [this first slice](docs/IMPLEMENTATION_PLAN.md#m1--first-slice). |

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
cd prototype
npm install
npm start        # the Mac window
npm run dev      # in an ordinary browser, on any system
```

## Before you send a pull request

- `npm run build` must pass. It also checks the types.
- If something visible changed, run `npm run check`. It opens every screen in Google Chrome in several looks and sizes, and finds clipped text, weak contrast and lost keyboard focus. It takes about ten minutes. `ONLY="part of a task name" npm run check` runs one task.
- On a Mac, `npm run check:window` tests the real window.
- Add a picture of before and after if it can be seen.
- Keep it small. One pull request does one thing.

Working with an AI agent is fine here. Run the result yourself, and only send what you understand and can explain.

## A few rules

- **Simple words.** Paradox is for people who are new to AI too. If a button needs an explanation, it needs a better name.
- **No tracking, no keys, no extra costs.** Nothing may send data anywhere, or need a paid API to try.
- **Say where things come from.** Pictures, fonts and copied code need a free license and a line in [THIRD_PARTY.md](THIRD_PARTY.md).
- **Be kind.** Talk about the work and not about the person.

What you contribute is under the [Apache License 2.0](LICENSE), like the rest. Report a security problem privately with “Report a vulnerability” on the [Security page](https://github.com/Paradoxicaly/Paradox/security), not in an issue.
