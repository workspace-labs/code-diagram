# DESIGN.md: code-diagram
> v8 · Approved 2026-12-09

## The feel
A control room: quiet, near-black or plain daylight, with colour only where it means something. One look, called Control room, in two colours (Dark and Light) and two styles (Clean and By hand). No other look ships with the skill.

## Colors
| Name | Color | Used for |
|---|---|---|
| Background | Dark #0e1011 · Light #eef0f0 | the page |
| Card | Dark #141618 · Light #ffffff | cards, panels, the count strip |
| Text | Dark #f1f2f2 · Light #0e1011 | all reading text |
| Quiet text | Dark #9a9ea2 · Light #5d6165 | file names, hints, second lines, the "File found only" mark |
| Main color | Dark #ffffff · Light #0e1011 | the working path, the lit button, focus rings |
| On main | Dark #0e1011 · Light #ffffff | text on the main color |
| Lines | Dark #2b2e31 · Light #d3d6d8 | dividers and card edges |
| Error | Dark #e5412d · Light #c2321f | a stop, where a request ends early |

One more colour carries meaning and is never decoration:
- **Works:** Dark #55c26a · Light #1f7a34. A step that works, and the "Checked" mark.
- Changed 2026-12-07: the Error colour was also for ATTENTION, and a Disagrees colour (Dark #f0913a · Light #a35709) marked where documents disagree with the code → both uses parked with those features (PRD v3). The values stay written here for the day they return.
- **Changed:** Dark #f0913a · Light #a35709. A box whose lines are different from when the diagram was drawn, and a file that moved or is gone.
  - Changed 2026-12-08: the parked Disagrees colour → the Changed colour, the same two values, because Mohammad approved an orange "changed" mark for version 0.2.0 and these values are already measured for contrast.
  - Changed 2026-12-09: added for version 0.3.0: the pen writes and draws in the Changed colour, because the pen points at what changed. Red stays for a stop.

## Fonts
| Use | Font | Size |
|---|---|---|
| Headings | Clean: Outfit · By hand: Patrick Hand | 30 px (page), 21 px (part) |
| Text | Clean: Outfit · By hand: Patrick Hand | 14.5 px in panels (16.5 px By hand), 12.5 px on cards |

The font files are in `skills/code-diagram/assets/fonts/` (free, SIL Open Font License), with their licence texts beside them. The project uses them from there, not
from the internet. Each diagram carries its fonts inside its own file. The real lines of code in a panel use the reader's own fixed-width font.

The pen writes in Patrick Hand in every look, Clean as well: 17 px on a board, 18 px in a panel, 19 px on the Notes page. A Clean diagram carries Patrick Hand only when it has pen notes.
- Changed 2026-12-09: Patrick Hand in By hand only → also for the pen's notes in Clean, because a note must read as written by a pen in all four looks. A Clean file with notes grows by about 0.3 MB.

- Changed 2026-12-07: fonts in `docs/fonts/` → fonts in `skills/code-diagram/assets/fonts/`, because an installed skill carries only its own folder and must find its fonts there.

## Shapes and spacing
- **Corners:** 14 px on cards, 20 px on the click panel, fully round on marks and buttons.
- **Spacing:** steps of 4, 8, 16, 24 and 32 px; nothing in between.
- **By hand:** every card and line is drawn as a rough pen stroke, gone over twice, the same on every build.

## Pieces
- **Button:** the path buttons in the title bar. A round pill; the chosen one is filled with the Main color, the others are Quiet text. They work with no JavaScript.
- **Card:** one thing in the project. A 1 px edge, the plain words on the big line, the file name under it in Quiet text, and a mark in its top right corner: "Checked" in the Works colour, or "File found only" in Quiet text. A card with no file is never drawn. On a board (a part page or End to end) a card shows its name and at most one quiet line, with a small dot in its lower corner: filled in the Works colour for "Checked", hollow in Quiet for "File found only". The file name and the words are in its click panel, and the board's key says what both dots mean.
  - Changed 2026-12-08: one card shape → a compact card with a dot on boards, because Mohammad approved every part page as a one-screen board.
- **Changed mark:** a changed box has its edge in the Changed colour and the word CHANGED where its mark was; on a board, its dot is filled in the Changed colour and a small tag says "changed". Its click panel says CHANGED SINCE THE DRAWING and shows two lines above the real lines: "was" and "now". A box whose file is not there says FILE MOVED OR GONE in the same colour. The count strip counts the changed boxes and links to each one, and counts the new files on no page. The key says what the orange means.
  - Changed 2026-12-08: no Changed mark → added for version 0.2.0, as in the sample he saw (`html-tries/try-15-what-changed/` in the idea folder).
- **Guidance:** every mark carries one plain sentence in its click panel, in Text colour: what the mark means and what to ask the agent. A marked diagram has a "What to do now" box directly under the count strip: a Card with the same guidance in two or three lines, only the lines that apply. It uses the pieces and colours already here; nothing new is drawn, and no pen yet.
  - Changed 2026-12-09: no pen yet → the pen is added in version 0.3.0 (the Pen piece below). The guidance words stay, and the "What to do now" box also says to follow the pen notes.
  - Changed 2026-12-09: no guidance → added for version 0.2.0 (PRD M14), because the marks showed facts without saying what to do.
- **Pen:** shown only when boxes changed, always in the Changed colour, drawn as a pen stroke in all four looks. Its pieces:
  - *Circle and number:* a loose pen circle round each changed box, a little outside its edge, and a small numbered ring at its top left corner. The orange edge, the dot and the word "changed" stay.
  - *Note:* one for each changed line on a page, handwritten, tilted about one degree, starting with the numbered rings of its boxes. The first says "Start here. Line 40 of auth.server.ts changed. Press the box to see it."; the others "Same line 40 as note 1. Check these 2 boxes again." It sits in an empty place of the board near its boxes and never covers a box or its words. The board keeps its size and place. With no empty place, in a narrow window, or in a browser that cannot place it, the note is written under the board.
  - *Line:* a pen stroke gone over twice, from the note to each of its boxes, ending in a small open arrow tip beside the box. It passes under the other boxes, so it shows only in the gaps. A box above the note is reached at its lower corner, clear of the diagram's own arrows. With the mouse on the line, its note or its box, or the keyboard on the note or the box, the whole line shows on top and a little stronger, like a card's edge under the mouse. On the first page, a short pen arrow points up from the note to its card.
  - *The line of code:* in the click panel, a pen circle round the "now" line, and under it a note with the box's number: "This is the line. It read … Now it reads …", the two words underlined with a wavy pen line.
  - *Notes page:* the last page, named Notes. Each changed line once, then "N boxes read this line:" and the numbered boxes, each a link to its box, then "What to do now". The word "teacher" appears nowhere.
  - Added 2026-12-09 for version 0.3.0 (PRD M15 to M18), as in the sample he approved (`html-tries/try-18-teacher-pen/` in the idea folder), built on his first pen sample (`html-tries/try-16-teacher-marks/`).
- **Question:** a six-sided box with the question and the limit under it.
- **Stop:** a pill with an Error edge, where a request ends early.
- **Click panel:** opens under the title bar, never on top of it, when a card is clicked. It shows the mark, the name, the file, what the agent says the code does, and under that the real lines copied from the file by the tool, with their line numbers. The tool hides key and password values it recognizes in those lines.
  - Changed 2026-12-09: A key's letters are always hidden. → The tool hides key and password values it recognizes in those lines.
- **Count strip:** at the top of the diagram: how many cards, how many a fresh agent checked, and the line that an AI agent drew it and it can be wrong.
- **Input:** None: the diagram has nothing to type into.
- **Error message:** None: the diagram shows how the project works and marks nothing as wrong.
  - Changed 2026-12-07: the ATTENTION mark and the Disagreement mark → parked (PRD v3). Their approved design is kept in the idea folder.

## Must-have rules
- **Devices:** a browser on a phone or a computer, on Windows, Mac or Linux. Everything opens and can be tapped with no JavaScript.
- Text contrast at least 4.5 : 1 (measured 2026-12-07 for every text colour and both meaning colours, in Dark and in Light, on the page and on cards). In Light the meaning colours are a little darker than in the first samples, his pick from a before-and-after picture, so small words pass.
- Wherever a keyboard is used, all interactions support it and have a visible focus ring.
- Motion stays off for people who turn it off. Nothing on the diagram moves.
  - Changed 2026-12-09: added: this holds for the pen. A pen line under the mouse only shows whole and a little stronger; it never runs, blinks or slides. Mohammad refused a moving line.
- A mark never changes an approved board: no pen piece moves a board, resizes it or covers a box's words.
  - Added 2026-12-09, because Mohammad refused a note strip that squeezed the board.
- Colour is never the only sign: "Checked" and "File found only" are always written as words in the click panel and in the key. On a board the sign on the card is the dot's shape, filled or hollow. A changed box always carries the word "changed" or CHANGED beside its colour.
  - Changed 2026-12-09: added: a pen note is tied to its boxes by their numbers as well as by its line, so it reads the same where the line cannot be drawn.
  - Changed 2026-12-08: always written as words on the card → as words in the panel and the key, and as the dot's shape on a board card, because a board card has no room for the words.
- Card edges keep the quiet Lines colour on purpose, in Dark and in Light. It measures about 1.4 : 1 against the page in Dark and 1.3 : 1 in Light, under the 3 : 1 asked of controls, and stays that way: the quiet edge is the approved look, and a card is found by its words and its mark, not by its edge. The focus ring, arrows (also when faded) and the red stop edge do meet 3 : 1.
  - Changed 2026-12-07: no line about card edges → card edges stay quiet on purpose, because Mohammad decided so when a builder proposed brighter edges, and no later agent should change them.

## Ready values
```css
:root {
  --color-background: #0e1011;
  --color-card: #141618;
  --color-text: #f1f2f2;
  --color-quiet: #9a9ea2;
  --color-main: #ffffff;
  --color-on-main: #0e1011;
  --color-lines: #2b2e31;
  --color-error: #e5412d;
  --color-works: #55c26a;
  --color-changed: #f0913a;
  --font-heading: "Outfit", sans-serif;
  --font-text: "Outfit", sans-serif;
  --radius: 14px;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 16px;
  --space-4: 24px;
  --space-5: 32px;
}
:root.light {
  --color-background: #eef0f0;
  --color-card: #ffffff;
  --color-text: #0e1011;
  --color-quiet: #5d6165;
  --color-main: #0e1011;
  --color-on-main: #ffffff;
  --color-lines: #d3d6d8;
  --color-error: #c2321f;
  --color-works: #1f7a34;
  --color-changed: #a35709;
}
:root.by-hand {
  --font-heading: "Patrick Hand", cursive;
  --font-text: "Patrick Hand", cursive;
}
```
