# Paradox design system

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** Starting values for the [prototype](DESIGN_PROTOTYPE.md), which decides them. The owner's approval freezes them. Layout and behavior are in the [interface proposal](UI_UX.md). Nothing here is implemented or certified for accessibility.

## Character

A precise Mac instrument with a good reading page inside it. Four things should make a cropped screenshot recognizable without a logo.

1. **Proof is drawn.** A solid line in one reserved color runs beside code that a check has passed. When the code changes, the line loses its color and breaks at the edit. [What each state looks like](UI_UX.md#proof-you-can-see)
2. **Everything else is ink.** Text, icons, buttons, links, focus and selection use black, white and gray. A calm screen has no color at all, so any color means something.
3. **Three faces, three jobs.** System sans for the interface. A serif for notes and plans. Monospace for code, paths and raw output.
4. **Panes to the top edge.** No title bar and no status bar. One header, one divider and one foot, whatever the pane holds.

Use flat surfaces, fine dividers, consistent icons and whitespace that supports scanning. Avoid gradients, marketing illustrations, dashboard cards, glass effects and decorative motion. Round 1 may try the Mac's own window material in the sidebar, and nowhere else. Light, dark and system appearance get equal care.

## Color roles

Use roles, never a hard-coded color. Proposed opaque values:

| Role | Light | Dark | Use |
|---|---|---|---|
| canvas | `#FFFFFF` | `#17181A` | Reading and editing surface |
| sidebar | `#F4F5F6` | `#202124` | Navigation |
| raised | `#FFFFFF` | `#282A2E` | Menus and overlays |
| hover | `#E9EBEE` | `#303238` | Pointer hover |
| selected | `#DFE2E7` | `#3A3D44` | Selected row, with heavier text and a mark at its edge |
| divider | `#D5D8DD` | `#44474E` | Thin boundaries, never the only sign of a state |
| ink | `#202124` | `#F0F1F3` | Text, icons, links, focus ring, filled buttons |
| ink secondary | `#4C525C` | `#BCC0C9` | Metadata and secondary labels |
| **proof** | `#2B55B0` | `#9BBEFF` | A check that applies to what you see. **Nothing else, ever.** |
| needs you | `#7A5300` | `#F0CA72` | A decision is waiting |
| failed | `#A62D36` | `#FFADB2` | A failure, and buttons that destroy something |
| added, removed | `#176B45`, `#A62D36` | `#8AD6AD`, `#FFADB2` | Diffs only, over a tint, always with `+` and `−` |
| out of date | `#596069` | `#B0B5BF` | Proof that no longer applies, always dashed and with a reason |

**Links** are ink with an underline. **The focus ring** is 2 px of ink. **The main button** is filled with ink.

**Code** uses few colors, so that a diff and its proof stay easy to see. Comments step back, strings and names differ slightly, and keywords rely on weight. The same theme covers diffs, files and code in notes.

**Calculated contrast.** Every text role reaches at least 4.9:1 on all five surfaces in both themes. The lowest is out-of-date text on a selected row in the light theme. Selected and hovered rows differ by only 1.1:1 to 1.2:1, which is why a selected row also gets heavier text and an edge mark. For the most common red-green color blindness, added and removed look almost the same in the dark theme, so the signs and positions carry that meaning. The proof color stays clearly apart from both.

Test the real surfaces too, including tints and disabled states. Aim for WCAG AA at least: 4.5:1 for normal text, 3:1 for large text and meaningful shapes. Never fade text to show that something is disabled. Say why instead. Offer a high-contrast mode and follow the system setting.

## States

One set of words and marks for sessions, tasks, checks and computers. Other documents use these words.

| On screen | Means | Mark | Color |
|---|---|---|---|
| **Needs you** | An approval, a question or a sign-in is waiting | `!` | needs you |
| **Working** | The provider reports activity | Half-filled circle. It never pulses. | none |
| **Finished** | The turn ended. It says nothing about whether the work is right. | Filled dot until you have looked, then none | none |
| **Interrupted** | You or a crash stopped it | Broken circle | none |
| **Failed** | The turn or check ended with an error | Cross | failed |
| **Outcome unknown** | Paradox cannot tell what happened | Question mark | none |
| **Unreachable** | The computer or process cannot be reached, always with the last known time | Outline | none |
| **Marked done** | You set this on a task | Check mark. Nothing else gets one. | none |

A status always has a word beside its mark or in its label. The Inbox count is the number of "Needs you" and "Failed" items you have not dealt with.

## Type and spacing

Use the platform's system font for the interface and its monospace font for code, terminal and paths, with no font from the network. Notes and plans use a serif at 16/26 px, shipped with the app. Round 1 compares three with open licenses: [Source Serif](https://github.com/adobe-fonts/source-serif), [Newsreader](https://github.com/productiontype/Newsreader) and [Literata](https://github.com/googlefonts/literata). The user can switch notes to the system face.

| Size / line | Used for |
|---|---|
| 12/18 px | Secondary metadata |
| 13/20 px | Lists, code, dense text |
| 14/21 px | Conversations and settings |
| 16/24 px | Section titles |
| 16/26 px | Notes and plans |
| 20/28 px | Page titles |

Two weights, 400 and 600. Prose lines hold about 65 to 85 characters. Interface and editor text can be resized separately. A long path or name is never cut off without a way to see all of it.

Spacing steps are 4, 8, 12, 16, 24 and 32 px. Rows are 32 px high in compact lists and 40 px in comfortable ones. Pane padding is 16 px, sections are 24 px apart. The sidebar is 240 px, a pane header 44 px, the foot 28 px. Dividers are 1 px, controls have a 4 to 6 px radius, menus and composers 8 px. No shadows except a faint edge on overlays.

## Components

- **Navigation row.** Icon, label, optional state and count. Selected, hovered, focused and unread look different from each other.
- **Foot.** One sentence about proof and one action. It never hides a failed or out-of-date check. With several checks it names the worst one and how many others there are.
- **Pane.** Header, content, optional toolbar and a resize handle that the keyboard can reach. The pane menu offers split, move, open beside and close.
- **Button.** Main, secondary, quiet for toolbars, and destructive. An icon-only button has a name and a tooltip. While it works, a button says so and cannot be pressed twice.
- **Field and composer.** A lasting label, a hint, clear focus, error and disabled reasons. An attachment shows its name, where it goes and how to remove it. Send, queue and stop are separate.
- **Menu and palette.** The search field has focus on opening. Results are grouped with type and project. Escape closes and returns focus. An action with consequences never hides behind Enter.
- **Activity line.** Actor, action, state, time, and the raw result one click away. No invented percentages.
- **Diff.** Path, what it is compared with, line numbers, `+` and `−`, comments and the proof line. Binary, very large and changed-while-open files each have their own state.
- **Dialog.** Only for a real decision. It names the scope and consequence, offers a safe way out and returns focus. Progress that blocks nothing belongs in its pane.

## Interaction rules

Every action is visible or in the command palette first, and faster by keyboard second. Shortcuts follow the platform, can be changed and never steal typing from a terminal or editor. Escape closes something temporary and never stops an agent. A destructive action names its exact target and keeps recoverable work where it can. Something unavailable says what it is waiting for and keeps your draft and selection.

Dividers move by drag and by keyboard, within limits. A size you set is never overwritten. Restoring a layout opens views and never runs a command. Details and full logs are one action away, but identity, place of work, permissions, errors and waiting decisions are always in view.

Motion shows where something went, in 100 to 150 ms. No looping, parallax or movement tied to an agent's progress. With reduced motion, changes are instant.

## Prototype checks

The prototype runs in a plain Electron window, so the window frame, sidebar material and text rendering are real. The menu bar item and notifications are drawn, and M1 confirms them in the app.

Check contrast on real composited surfaces in both themes, for selected, hovered, error and diff states. Test 200% zoom, narrow windows, long paths and labels, keyboard only, VoiceOver, reduced motion and high contrast. Test dense lists, large diffs, offline states and terminal focus before fixing values. When something is off, correct the token. Never patch one screen.
