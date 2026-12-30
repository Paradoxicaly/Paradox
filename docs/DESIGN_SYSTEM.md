# Paradox design system

**Proposed · December 25, 2026, revised December 30 after the owner found the look too plain.** These are the values the [prototype](DESIGN_PROTOTYPE.md) uses now. The owner's approval freezes them. Layout and behavior are in the [interface proposal](UI_UX.md). Nothing here is implemented or certified for accessibility.

## Character

A precise Mac instrument with a good reading page inside it. Five things should make a cropped screenshot recognizable without a logo.

1. **Proof is drawn.** A solid line in one reserved color runs beside code that a check has passed. When the code changes, the line loses its color and breaks at the edit. [What each state looks like](UI_UX.md#proof-you-can-see)
2. **Neutral surfaces, one color from a ruler.** Text, icons, buttons and surfaces are black, white and gray. The chosen ruler colors the wordmark, the engraving, the focus ring, progress and switches, and nothing else. It is never poured over the window.
3. **Layers you can see.** A dark well lies below the page, cards and dialogs lie above it. Each layer has its own gray and a fine edge.
4. **Three faces, three jobs.** Geist for the interface. A serif for notes and plans. Monospace for code, paths and raw output, never for titles or labels. Gloock appears in the wordmark and on the first start only.
5. **Panes to the top edge.** No title bar and no status bar. One header, one divider and one foot, whatever the pane holds.

Use fine edges, consistent icons and whitespace that supports scanning. A card holds one thing you can act on: an order, a request, a project. Avoid gradients, marketing illustrations, rows of numbers in boxes and decorative motion. Only the ground behind a dialog is blurred. The plain look may use the Mac's own window material in the sidebar, and nothing else does. Light, dark and system appearance get equal care.

## Color roles

Use roles, never a hard-coded color. Proposed opaque values:

| Role | Light | Dark | Use |
|---|---|---|---|
| well | `#F5F5F6` | `#0B0B0C` | Fields, code, and groups of choices inside a dialog |
| canvas | `#FFFFFF` | `#111113` | Reading and editing surface |
| sidebar | `#F7F7F8` | `#17171A` | Navigation |
| raised | `#FFFFFF` | `#1C1C1F` | Cards, the message box, menus and dialogs |
| hover | `#EFEFF1` | `#242428` | Pointer hover |
| selected | `#E5E5E8` | `#303035` | Selected row or segment |
| divider | `#DCDCE0` | `#313136` | Thin boundaries, never the only sign of a state |
| rim | ink at 10% | white at 12% | The edge of everything raised |
| ink | `#18181B` | `#F4F4F5` | Text, icons, links, the main button |
| ink secondary | `#4E4E57` | `#B9B9C0` | Metadata and secondary labels |
| ink faint | `#666670` | `#96969F` | Times, counts and hints. A selected row uses the secondary ink instead. |
| **proof** | `#2B55B0` | `#9BBEFF` | A check that applies to what you see. **Nothing else, ever.** |
| needs you | `#7A5300` | `#F0CA72` | A decision is waiting |
| failed | `#A62D36` | `#FFADB2` | A failure, and buttons that destroy something |
| added, removed | `#176B45`, `#A62D36` | `#8AD6AD`, `#FFADB2` | Diffs only, over a tint, always with `+` and `−` |
| out of date | `#596069` | `#B0B5BF` | Proof that no longer applies, always dashed and with a reason |

Console uses a darker canvas, `#0A0A0B`. All values are in [`tokens.css`](../prototype/src/styles/tokens.css).

**A ruler** adds one accent for light and one for dark, and mixes a little of its color into selected rows: 12% in light, 7% in dark. Without a ruler the accent is ink. The values are in [`rulers.css`](../prototype/src/styles/rulers.css).

**Links** are ink with an underline. **The focus ring** is 2 px of the accent, and a field gets a soft ring outside its line. **The main button** is filled with ink, whatever the ruler. Each place has one.

**Code** uses few colors, so that a diff and its proof stay easy to see. Comments step back, strings and names differ slightly, and keywords rely on weight. The same theme covers diffs, files and code in notes.

**Calculated contrast.** Every text role reaches at least 4.5:1 on every surface where it is used, with every ruler, in both themes. The lowest is out-of-date text on a selected row in Caesar's light theme, with 4.7:1. For the most common red-green color blindness, added and removed look almost the same in the dark theme, so the signs and positions carry that meaning. The proof color stays clearly apart from both.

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

The interface uses [Geist](https://github.com/vercel/geist-font), shipped with the app under the SIL Open Font License. It won a comparison of eight open faces on December 30. Code, terminal and paths use the platform's monospace font, and key hints use the system font, because it has the best signs for ⌘ and ⇧. No font comes from the network. Notes and plans use a serif, shipped with the app. The prototype compares three with open licenses: [Source Serif](https://github.com/adobe-fonts/source-serif), [Newsreader](https://github.com/productiontype/Newsreader) and [Literata](https://github.com/googlefonts/literata). The user can switch notes to the interface face.

| Instrument | Blend and Console | Used for |
|---|---|---|
| 12.5 px | 12 px | Secondary metadata |
| 14/21 px | 13/19 px | Lists and dense text |
| 12.5/20 px | 12/18 px | Code |
| 15/24 px | 14/22 px | Conversations |
| 16/26 px | 15/24 px | Notes and plans |
| 24 px | 21 px | Page titles |
| 18/26 px | 18/26 px | Dialog titles, over text of 14/21 px |

Three weights: 400 for text, 500 for names and buttons, 600 for titles. Titles are set a little tighter. Prose lines hold about 65 to 85 characters. Interface and editor text can be resized separately. A long path or name is never cut off without a way to see all of it.

| | Instrument | Blend and Console |
|---|---|---|
| Row, button, header | 34, 34 and 48 px | 29, 30 and 40 px |
| Pane padding | 20 px | 16 px |
| Corners of controls | 9 px | 8 and 7 px |
| Corners of cards, message box, dialogs | 13, 16 and 18 px | the same, 12 px for Console's message box |

A dialog has 24 px of padding, and its buttons are 36 px high. The corner of something inside is smaller than the corner around it.

## Components

- **Navigation row.** Icon, label, optional state and count. Selected, hovered, focused and unread look different from each other.
- **Foot.** One sentence about proof and one action. It never hides a failed or out-of-date check. With several checks it names the worst one and how many others there are.
- **Pane.** Header, content, optional toolbar and a resize handle that the keyboard can reach. The pane menu offers split, move, open beside and close.
- **Button.** Main, secondary, quiet for toolbars, and destructive. An icon-only button has a name and a tooltip. While it works, a button says so and cannot be pressed twice.
- **Field and composer.** A lasting label, a hint, clear focus, error and disabled reasons. An attachment shows its name, where it goes and how to remove it. Send, queue and stop are separate.
- **Menu and palette.** The search field has focus on opening. Results are grouped with type and project. Escape closes and returns focus. An action with consequences never hides behind Enter.
- **Activity line.** Actor, action, state, time, and the raw result one click away. No invented percentages.
- **Diff.** Path, what it is compared with, line numbers, `+` and `−`, comments and the proof line. Binary, very large and changed-while-open files each have their own state.
- **Choice.** An icon, a name and one line about it, in a dialog that asks how to begin. The most likely one stands first, raised, and shows that Return takes it. The others share one well below.
- **Dialog.** Only for a real decision. It names the scope and consequence, has a close button at the top right, offers a safe way out and returns focus. Progress that blocks nothing belongs in its pane.

## Interaction rules

Every action is visible or in the command palette first, and faster by keyboard second. Shortcuts follow the platform, can be changed and never steal typing from a terminal or editor. Escape closes something temporary and never stops an agent. A destructive action names its exact target and keeps recoverable work where it can. Something unavailable says what it is waiting for and keeps your draft and selection.

Dividers move by drag and by keyboard, within limits. A size you set is never overwritten. Restoring a layout opens views and never runs a command. Details and full logs are one action away, but identity, place of work, permissions, errors and waiting decisions are always in view.

Motion shows where something went, in 100 to 150 ms. No looping, parallax or movement tied to an agent's progress. With reduced motion, changes are instant.

## Prototype checks

The prototype runs in a plain Electron window, so the window frame, sidebar material and text rendering are real. The menu bar item and notifications are drawn, and M1 confirms them in the app.

Check contrast on real composited surfaces in both themes, for selected, hovered, error and diff states. Test 200% zoom, narrow windows, long paths and labels, keyboard only, VoiceOver, reduced motion and high contrast. Test dense lists, large diffs, offline states and terminal focus before fixing values. When something is off, correct the token. Never patch one screen.
