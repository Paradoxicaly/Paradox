# Try Claude Code in a terminal that listens

You use Claude Code as always. The program around it notes when a state changes, which files the hooks name and which files Git sees. It does not type, does not answer questions and does not save what you write.

It runs on your own plan, so a few small turns count towards your limit. Choose a project with Git in which a small change does no harm.

```sh
cd experiments/providers/claude
npm install
npm run try -- ~/path/to/a/project
```

1. Ask for a small edit in one file.
2. Ask it to change another file **with a shell command**. Refuse the first time, then allow it.
3. Ask for something longer and press Esc in the middle.
4. Make the window narrow and wide again, and paste a few lines.
5. Leave with `/exit`.

You then see a table: each hook, how long before or after it the report came, the files only Git noticed, and programs that still run. The same goes into a `trial-….jsonl` beside this file, which Git ignores.

If you see a "Settings Warning" at the start, your version does not know one of the hooks. Please note its name.

| Command | What it does |
|---|---|
| `npm test` | Tests with a stand-in program, no account |
| `npm run watch -- <a folder you trust>` | Starts the real program three times, types nothing, sends no prompt |
