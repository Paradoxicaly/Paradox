# Paradox prototype

Run `npm start` for the Mac window or `npm run dev` and open the local address in a browser.
Use `npm run check` to build and check the prototype in headless Google Chrome on port 5217.
Screenshots go in `check-results/`. To check a running copy, use `URL=http://127.0.0.1:5199 node check.mjs`.
`ONLY=screens` checks one look and size, and `ONLY="part of a task name"` runs one task.
`npm run check:window` drives the Mac window: the first start, the lesson, a folder, a dropped file, the browser, closing, coming back and quitting while agents work.
`npm run memory` measures what the window needs, about four minutes. Both show the window without taking the keyboard.

## Start here

1. Run `npm start` and choose a look. The window is empty.
2. Click “Show me how it works”. Five steps on a practice page, about two minutes.
3. Add a project of your own, or try the suggestions above the message box.
4. Open Settings with ⌘, or the gear. “Agents work without asking” is on. Turn it off, ask for a price list, and the request waits in the inbox.
5. “Show more tools” brings search, plans, notes, sessions and code.
6. Press ⌘L and open any site, or click “Point at something”. Click a part of the page and write “Make this bigger”.
7. “Fill with invented work” shows three projects with many agents. Everything below needs both switches.

⌥⌘0 shows the comparison panel. “Reset” in it starts over.

## Keys

- ⌥⌘\ cycles through Instrument, Blend and Console. ⇧⌘L switches light and dark.
- ⌥⌘0 shows or hides the comparison panel.
- ⌘0 returns to the orchestrator. ⌘U opens the files. ⌘I opens the inbox.
- ⌥⌘1 opens Codex, ⌥⌘2 Claude Code, ⌥⌘3 four agents, ⌥⌘4 a plan, ⌥⌘5 a note, ⌥⌘6 the orchestrator and ⌥⌘7 the first start.
- ⌘L opens the browser with the cursor in the address. ⌘[, ⌘] and ⌘R go back, forward and reload. With Point on, the arrow keys choose a part, ↩ takes it and Esc stops.
- ⌘K searches and runs commands. ⌘P finds files. ⌘/ shows the shortcuts. ⌘, opens Settings and ⇧⌘/ Help.

## Try the orchestrator first

1. Choose a ruler. The coin at the bottom of the sidebar changes it later.
2. Click “Two projects at once” and press ↩. Both projects open as tabs on the right.
3. Open ⌘I and answer the question about the price. With “Agents work without asking” off, a migration waits there later.
4. While that runs, open a project's tab and tell its lead something else.
5. Press ⌘U and click a file, type `@` in a message, or drag a file in from the Finder.
6. Click an agent in the sidebar to see its conversation and changes.
7. When an order is done, choose “Look at the result”, then “See every change”. A web page shows Before and After instead, and “Open large” fills the window.

## Ten more things to try

1. Turn “Agents work without asking” off and press “Reset”. Open ⌘I and refuse a Codex request. Look for your answer in the conversation.
2. Open Midnight crossings from the inbox and read the request in Claude Code’s terminal.
3. In ⌥⌘1, edit a changed line in holds.ts. Watch the proof line, undo with ⌘Z, then run the check again.
4. Click a line number, write a comment, press ⌘↩ and send it to Codex.
5. Ask Codex what happens when two tabs pay at the same time. Read the changes as they arrive.
6. Open Preview, choose a ferry seat and watch the timer.
7. Split a pane with ⌘\ and move with ⌥⌘ and an arrow. Close with ⌘W. The work continues.
8. In ⌥⌘4, select a criterion with old evidence and inspect the check.
9. In ⌥⌘5, type `[[` and a new title. Choose Create, then follow the link with ⌘↩.
10. Open Lighthouse Logbook Import and Archive Tools and inspect its files before deciding on trust.

## What is simulated

The browser is real in the Mac window. It opens any site, and words that are no address go to DuckDuckGo. It has its own sign-ins, which “Forget all sites” in Settings removes. Under `npm run dev` it shows only the pages of your projects.
The projects, sessions and notes are invented. Scripts play the agents and terminals.
The preview and checks use the example files. No real payments, commands or test suites run.
Only these orders have a script: opening hours, price list and warmer colors on the practice page, changing the date of a ticket in Ferrywell, and showing the harvest in Potting Shed. On the practice page you can also point at a part and ask for it to be bigger, smaller, another color, gone, or to say something else. Any other order goes through its steps and changes nothing.
A project you add keeps its name and nothing else. Its folder is not opened or created.
“Latest on this Mac” in the files is invented as well. A file you drag in is real, but only its name and path are used, and nothing reads it.
You can edit, search, link notes and move panes. Treat edits as temporary.

The engravings are listed in `../experiments/looks/rulers/SOURCES.md`, and the photograph and fonts of the bakery page in `src/mock/practice/SOURCES.md`.
The interface is set in Geist, from the package `@fontsource-variable/geist`. The wordmark is Gloock, with its license in `src/styles/fonts/`. Both have the SIL Open Font License.
