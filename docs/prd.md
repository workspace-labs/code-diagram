# PRD: code-diagram
> v11 · Approved 2026-12-10

## What it is
code-diagram is a public skill for AI agents. For a project that is already built, the agent reads the code and draws how the project works inside, as one scrolling HTML page: every part of the project on its own page, and the last page showing everything end to end. It also marks where the documents disagree with the code, and where something was built wrong, with the evidence and how to fix it.
- Changed 2026-12-07: it also marks where the documents disagree with the code and where something was built wrong → it only shows how the project works, read from the code. Finding problems is parked, maybe as its own skill, because a diagram and a checker are different promises, and a checker needs many tests on real projects.
- Changed 2026-12-08: it only shows how the project works → it also shows what changed in the code since the diagram was drawn (version 0.2.0). Orange means a line is different from when it was drawn. It never says the code is wrong.
- Changed 2026-12-09: it shows what changed with an orange mark → it also guides with a pen (version 0.3.0): a circle and a number on each changed box, a short handwritten note on the board, a pen line from the note to the box, a circle on the exact line of code, and a last page that gathers the notes.

## The picture
- **Product**: code-diagram
- **The owner**: in their AI agent, then in a browser
  - M1: Answers its questions
  - M3: Says yes to the first page
  - M4: Scrolls every part
  - M6: Parked: reads what is wrong
  - M8: Asks for a part deeper
  - M9: Sees what changed
  - M11: Sees new files counted
  - M13: Decides on a second check
  - M14: Is told what each mark means
  - M15: Follows the pen to each change
  - M16: Follows a pen line with the mouse
  - M17: Sees the exact line circled
  - M18: Reads every note on one page
- **A buyer or developer**: in a browser
  - M2: Finds the file behind a card
  - M4: Scrolls every part
  - M5: Parked: documents disagree
  - M7: Trusts a checked diagram
  - M12: Is told when not to trust it

## Why
Today a project has its workflow, which shows how the work runs, but nothing shows how the app works inside the code. The only way to explain a project is by talking. A year later, when something looks wrong, the owner has nothing to point at and nothing to show the agent. A buyer's IT people ask "how does the backend work?" and there is no page that answers. And when an agent builds something the wrong way, such as a key inside the frontend or no backend at all, an owner who never studied software cannot see it.
- Changed 2026-12-07: the last sentence stays true as a need, but this skill no longer answers it: finding what was built wrong is parked.

## Who it's for
- **The owner who never studied software**: to understand their own project, to point at the place where something is wrong, and to show instead of explain.
- **A buyer, or a developer taking over**: to see how the project works inside before reading any code. The deep parts (data, keys) are handed over only when the owner decides.

## How it works today
1. The owner asks the agent how the project works, and the agent answers in words in the chat.
2. The owner cannot check the answer, cannot keep it, and cannot point at a part of it later.
- Changed 2026-12-08: for version 0.2.0, today is the skill at 0.1.2, drawn in `docs/workflow/` (the pair named "before 2026-12-08"). It draws the diagram, and it can say that an old diagram is older than the code. Eight gaps were confirmed by trying each one on a throwaway copy on 2026-12-08: it does not say which boxes changed; there is no diagram until every changed box is checked again; lines that only moved lose their Checked mark; a renamed or removed file stops the whole drawing; a new file is on no page and nothing says so; a diagram edited by hand still passes the check; a diagram of another project is called older, and a project with no saved versions cannot be compared; the diagram does not name the skill version that drew it. Mohammad chose to fix all eight in 0.2.0.
- Health check before the change: his read-only project checker read 48 code files and reported one finding, the README's hero picture is larger than 1 MB (`media/code-diagram-hero.png`). He chose to leave it. A health check reads the code and can miss problems, even when it reports no findings.
- Changed 2026-12-09: for version 0.3.0, today is the skill at 0.2.0, drawn in `docs/workflow/` (the pair named "before 2026-12-09"). It marks the changed boxes orange, shows the line as it was and as it is now, and says in words what to do. Mohammad looked at it as a beginner on 2026-12-09: the words say what to see, but nothing on the diagram leads the eye from one change to the next, and the changed line is not pointed at.
- Health check before the change (2026-12-09): his read-only project checker read 60 code files and reported two findings. The README's hero picture is larger than 1 MB (`media/code-diagram-hero.png`), already left by his choice. Five print lines remain in `skills/code-diagram/src/draw.mjs` (line 46 and four more); they are how the tool gives its answer in the terminal, and he chose to leave them. A health check reads the code and can miss problems, even when it reports no findings.

## How it will work
1. The owner asks for a code diagram. The agent checks the project is built, then asks how the diagram should be made.
2. The agent reads the code and finds the parts the project really has.
3. The agent shows the first page, "What this project has", and the owner says yes or points at what is wrong.
4. The agent draws every page. A second agent checks the diagram against the code.
   - Changed 2026-12-07: a second agent checks → a fresh copy of the agent checks when the owner's tool can start one; one agent is enough, see M7.
5. The agent hands the diagram to the owner and says what nobody checked.
6. The owner scrolls it, clicks any card, and can ask for any part deeper.
- Changed 2026-12-08: added for version 0.2.0, drawn in `docs/workflow/` ("After the change"):
7. Later, when the owner has an old diagram, the agent compares every box with the lines it was drawn from. The agent reports a detected edit to the drawing or an inability to find its cited paths. A matching path alone cannot establish which project was drawn.
8. When something changed, the changed boxes turn orange. The panel can show earlier words from its saved excerpt. The rest is still drawn. Lines that only moved keep their mark, a lost file says so, and new files are counted.
9. The owner decides whether the changed boxes are checked again by a fresh agent.
- Changed 2026-12-09: added for version 0.3.0, drawn in `docs/workflow/` ("After the change", 8 parts):
10. Where the pen can identify the changed line, the box also gets a pen circle and a number. The tool writes one short note for each changed line on a page, in an empty place of the board, with a pen line to each of its boxes. The changed line is circled inside the box's panel, and a last page named Notes gathers every note. This happens before the owner is asked about a second check.

## Who decides
- **Owner**: Mohammad, alone.

## What it must do
- Changed 2026-12-09: for version 0.3.0, M8 to M14 are marked (works today): version 0.2.0 does them, Mohammad checked them on 2026-12-09, and they must keep working. M15 to M18 are new.
- Changed 2026-12-07: in every Check below, and under How we know it worked, "the clinic" and "the made-up clinic" → a throwaway copy of SmartRoute, Mohammad's own test project, with made-up keys. No example project is built for the skill and none ships with it, because he did not ask for a website and does not want one: the skill shows only a code diagram.
- **M1.** The owner can ask for a code diagram; the agent refuses a project with no code, and asks its questions before reading anything. (works today)
  - Check: ask for a code diagram in an empty folder; the agent says there is no code to read and draws nothing. Ask again in the made-up clinic project; it asks its questions first.
- **M2.** Every card on the diagram is tied to a real file in the project. What the agent cannot find in the code, it does not draw. (works today)
  - Check: pick any five cards on the clinic's diagram and open the file each one names; every file exists and does what the card says.
- **M3.** The owner can see the first page, "What this project has", before anything else is drawn: one card for each part found, a faded card for a part the project does not have, and the agent waits for the owner's yes. (works today)
  - Check: run it on the clinic; only the first page is shown, it lists the parts the clinic really has and fades the ones it does not, and nothing more is drawn until the owner says yes.
- **M4.** The owner can scroll one HTML file where every part of the project has its own page (Frontend, Backend, API, Database, Keys and secrets), with End to end as the last page, and click any card to read about it in a panel. (works today)
  - Check: open the clinic's diagram; scroll from the first page to End to end without pressing any page button, and click three cards; each opens its panel under the title bar.
- **M5.** The owner can see where the project's documents disagree with the code, as an orange mark that says both sides.
  - Check: in a copy of the clinic, change one number in a document so it no longer matches the code; the diagram shows an orange mark on that card naming both numbers.
  - Changed 2026-12-07: must do → parked, under Later, because comparing documents with code is a kind of finding problems, and code-diagram does one job: how the app works, read from the code.
- **M6.** The owner can see what was built wrong. The first version looks for four things: a key or password in the frontend or in git, a door with no check, a frontend that talks straight to the database or an outside service, and a rule checked only on the screen. Each one gets a red line and the word ATTENTION on its place, a panel with what is wrong, the evidence, what it should be and what to do, and a place on the second page, which collects every wrong thing with how to fix it. No evidence, no ATTENTION.
  - Check: in a copy of the clinic, put a made-up key in the frontend; the diagram shows ATTENTION on it with the file and the line, the second page lists it with the steps to fix it, and the key's own letters are hidden. Run it on the clean clinic; there is no red and no second page.
  - Changed 2026-12-07: must do → parked, under Later and maybe as its own skill, because finding what was built wrong needs many tests on real projects, and a missed or false ATTENTION would cost the diagram its trust.
- **M7.** A second agent, which did not draw the diagram, checks it against the code before the owner sees it, and the first agent corrects what is not true. (works today)
  - Check: put one wrong file name into a drawn diagram by hand; the second agent reports that card, and the corrected diagram names the right file.
  - Changed 2026-12-07: a second agent always checks → one agent is enough to get a diagram; a fresh copy of the agent checks whenever the owner's tool can start one. Every card is marked "Checked" or "File found only", each panel shows the real lines from the file, the first page gives the count of checked cards, and the agent says in the chat whether a fresh agent checked, because people trust what an AI agent draws and the diagram must never look more certain than it is.
- **M8.** The diagram carries the date and the version of the code it was read from, and the owner can ask for any part to be opened deeper. (works today)
  - Check: the clinic's diagram shows the date and the code version at the top. Ask for the Database part deeper; that part is drawn again down to its functions.
  - Changed 2026-12-08: the date and the version of the code → the date, the version of the code and the version of the skill that drew it, because a diagram drawn by an older skill could not be told apart.
  - Check: the diagram's date line names the code version and "code-diagram 0.2.0". Check a diagram drawn by 0.1.2 with the new skill: it says an older code-diagram drew this file. Opening a part deeper works as before.
- **M9.** The owner can see which boxes changed since the diagram was drawn. Each changed box turns orange with the word CHANGED, and its panel can show the old and new line for a change within its saved excerpt. A change beyond a long function’s excerpt calls for a redraw. Every other box is still drawn and keeps its mark. No saved code version is needed. (works today)
  - Check: on a throwaway copy, change one line that a box reads, save no version, and check the old diagram: the agent names the boxes that read that line, a diagram is drawn, only those boxes are orange, one panel shows the old line and the new line, and the strip counts them. Do the same in a copy with no saved versions at all: the same orange boxes.
- **M10.** Lines that only moved are not called changed, and a missing file is marked when other cited files can still be compared. (works today)
  - Check: add three lines above a drawn line: its box keeps Checked and its panel shows the new line numbers. Rename one of two cited files: those boxes say FILE MOVED OR GONE, and every other box is drawn with its mark.
- **M11.** The owner can see how many of the project's files are new since the drawing and on no page. (works today)
  - Check: add one new screen file to the copy and check the old diagram: the top strip says 1 file is new since the drawing and on no page, and names it.
- **M12.** The agent reports detected changes to a saved diagram and tells the owner what its cited paths establish in the chosen folder. (works today)
  - Check: rewrite one box's title by hand inside the diagram file: the check says the file was changed after it was drawn and names that box. Rename every cited file in place. The check says it found none at their saved paths. Try an unrelated project that shares one cited path and check the report of matching and missing evidence. A copy with the original files still compares.
- **M13.** After the changed boxes are shown, the owner decides whether they are checked again. (works today)
  - Check: after M9's check the agent asks "Do you want the changed boxes checked again?" and does nothing until the answer. On yes, a fresh agent reads only the changed boxes, and the ones it agrees with return to Checked. On no, the marked diagram stays as it is.
- **M14.** Every mark comes with guidance in plain words: what it means and what to ask the agent. A marked diagram opens with a small "What to do now" box that says the same in two or three lines. (works today)
  - Check: open a marked diagram without knowing anything about code. The top box says what happened and what to ask. Press a changed box: "The code behind this box is different from when the diagram was drawn, so its words may no longer be true. Ask your agent: check the changed boxes again." A moved box says nothing needs doing. A box whose file is gone says not to rely on it and to ask for the diagram to be drawn again. The new-file line says the file is on no page and what to ask if it matters. No sentence says the code is wrong.
  - Added 2026-12-09: Mohammad looked at the marks as a beginner and found that they show facts but do not guide. His words: the teacher's mark is a helper, not only for a beginner but also for a software engineer.
- **M15.** The owner can follow a pen to each change. Every changed box has a pen circle and a number. For each changed line on a page there is one short handwritten note, in an empty place of that page's board, carrying the numbers of its boxes; the first note says "Start here". The board keeps its size and its place. When a board has no empty place, or the window is narrow, the note is written under the board. A diagram with no change has no pen.
  - Check: on a throwaway copy, change one line that boxes on three pages read, and make the marked diagram. Every changed box has a circle and a number; each of those pages has one note that names the line and carries its boxes' numbers; no note covers a box or its words. Open the same page of the unmarked diagram beside it: the board has the same size and sits in the same place. Make the window narrow: the notes are listed under the board with their numbers. Check a diagram where nothing changed: no pen anywhere.
  - Changed 2026-12-09: the board is compared with the unmarked diagram → with the same diagram as version 0.2.0 marks it, because the "changed" tag of 0.2.0 already makes a changed box a little taller (measured at 1650 px: Backend 786 → 816 px, API 712 → 748 px) and the pen must add nothing to that. Mohammad saw the three side by side and approved.
- **M16.** The owner can follow a pen line from a note to each of its boxes. The line passes under the other boxes. With the mouse on the line, on its note or on its box, or with the keyboard on the note or the box, the whole line shows on top, a little stronger. Nothing moves.
  - Check: on the marked diagram, put the mouse on a line where it shows between two boxes: the whole line shows from the note to the box, and the other lines stay as they were. The same from the note and from the box, and with the Tab key. Take the mouse away: the line goes back under. Nothing on the page moves at any time, and there is no JavaScript in the file.
- **M17.** When the pen can locate a change, it points to the line. For a line within the saved excerpt, the note can show its old and current words. For unseen lines a new drawing keeps only fingerprints.
  - Check: press a changed box: the "now" line is circled and the note names the word that changed, before and now. Change a line that holds a made-up key: the note shows no letter of the key, before or now.
- **M18.** The owner can read every note on one last page, named Notes: each changed line once, what it read before and now, and under it the numbered boxes that read it, each a link to its box. The page ends with what to do now.
  - Check: scroll to the last page of the marked diagram: it lists the changed line once with its boxes; press a number and the page jumps to that box. A diagram with no change has no Notes page. The word "teacher" is nowhere on any page.

## What it will NOT do
- It never changes the project's code. It shows what is wrong and how to fix it; fixing is a separate job.
- It is not a full security test. It looks for the four things in M6, and the diagram says so in one line, so nobody reads "no red" as "safe".
  - Changed 2026-12-07: it looks for the four things in M6 → it does not look for what is wrong at all. It shows how the project works, and the diagram says so in one line, so nobody reads a diagram as "safe".
- It does not draw a project that is not built. No code, no diagram.
- The tool hides recognized key and password values, along with values it finds for names the agent lists on the Keys page or supplies early in `privateNames`. Read the panels before sharing, because values under unlisted names or written in unfamiliar ways can still show.
  - Changed 2026-12-09: It never shows a secret: only a key's name and where it lives, never its letters. → The tool hides recognized values and values it finds for listed names. Read the panels before sharing.
- It never draws a guess.
- It never says a changed line is wrong. Orange means different from when it was drawn, nothing more.
- The pen never moves or resizes a board, never covers a box's words, and never moves by itself.
- The drawing tool reads the code and writes four HTML files on the owner's computer. The tool and the HTML files use no outside service. What the owner's agent sends to its provider depends on the owner's arrangement with that provider.
  - Changed 2026-12-09: makes a file on the owner's computer → writes four HTML files on the owner's computer, one for each look.

## Later
- Arabic, for the HTML: plain words in Arabic, names from the screen and the code in English. The agent then asks "Arabic or English?".
  - Changed 2026-12-08: for the HTML and the book → for the HTML only.
- Dropped 2026-12-08: the book (a PDF in A4 and A5). The diagram is read by pressing its cards, and a PDF cannot be pressed, so code-diagram stays HTML only.
- The other pages: sign-in and who can open what, outside services, background jobs, files and storage, and how the project gets to the user.
  - Changed 2026-12-08: his order after 0.2.0: first the Sign-in page (with Keycloak and LDAP boxes when the code has them) and a Docker page; last, the teacher's pen (a circle on the box, a number, a plain note in the margin).
  - Changed 2026-12-09: the teacher's pen last → the teacher's pen is the next version after 0.2.0 (the circle, the number, the note in the margin, and a last page that gathers them, starting with the changes), then the Sign-in and Docker pages, then ATTENTION and "Worth a look", because the pen is the guide and 0.2.0 carries only its words (M14).
  - Changed 2026-12-09: the teacher's pen, planned → built in version 0.3.0 as M15 to M18. The note sits in an empty place of the board, not in a margin, because Mohammad would not have the board squeezed to make room; and the pen is never called "teacher" on a page, because the skill is for everyone.
- More built-wrong things to look for, added one at a time.
  - Changed 2026-12-07: parked together with M6.
- Parked 2026-12-07: finding what was built wrong (the ATTENTION mark, its panel with the evidence and the steps, and the four things to look for). Its design is approved and saved. It may become its own skill, and must first be checked against the skills that already look for problems.
  - Changed 2026-12-08: may become its own skill → planned inside this skill, in a later version together with the teacher's pen, his decision. Still parked for 0.2.0. Two strengths of mark are agreed: ATTENTION for a real risk and "Worth a look" for a choice that works but makes people think. It still needs tests on real projects and the check against his other skills first.
- Parked 2026-12-07: the orange mark where the documents disagree with the code.

## Assumptions and risks
- **Assumption:** the agent can read all of the project's code and its documents.
- **Assumption:** a second agent is available to check the diagram.
- **Assumption:** a small made-up clinic project with real code exists, as the public example and as the test.
  - Changed 2026-12-07: a made-up clinic project → a throwaway copy of SmartRoute for the test, and no public example, because he did not ask for a clinic to be built. The clinic that was built is removed.
- **Risk:** the agent misreads the code and draws something untrue. The second agent's check (M7) and the file behind every card (M2) are the guard.
- **Risk:** a very large project may be too big to read in one go.
- **Risk:** people may mistake the diagram for a security check.
- **Risk:** people may read orange as "wrong". The key and the panel say it means changed since the drawing.
- **Risk:** the check catches a careless edit of the diagram file, not a careful forgery: someone who also rewrites the hidden fingerprints is not caught.
- On 2026-12-08 the earlier README picture measured over 1 MB. Mohammad kept it because it was outside the installed skill. On 2026-12-10 the JPEG linked from the README measured 677,723 bytes.
- **Risk:** the note on the board and its pen line need a recent browser (tried in Chrome only). An older browser shows the note under the board, tied to its boxes by their numbers; nothing is lost but the line.
- **Risk:** the tool may choose an empty place that reads badly on an unusual board. The note under the board is the fallback, and step by step each kind of board is looked at.
- **Risk:** five print lines remain in `skills/code-diagram/src/draw.mjs` (health check, 2026-12-09). Left as they are, his choice: they are how the tool gives its answer.
- TBD: what the skill does when no second agent is available. Decided when the TRD is written.
  - Changed 2026-12-07: TBD → it still draws, marks every card "File found only", and says on the first page and in the chat that nobody checked the meaning, because one agent must be enough to get a diagram.
- TBD: when the code changes later, whether the whole diagram is drawn again or only the changed part. Decided when the TRD is written.
  - Changed 2026-12-07: TBD → the whole diagram is drawn again in the first version; only the changed part comes later, because the first version must stay simple.
  - Changed 2026-12-08: the whole diagram is drawn again → the old diagram is compared box by box and the changed boxes are marked (M9 to M13). Reading everything again stays possible when the owner asks.
- TBD: whether the skill carries its own drawing tool, or the agent writes the pages each time. Decided when the TRD is written.
  - Changed 2026-12-07: TBD → the skill carries its own drawing tool, because every diagram must look the same and a tool can refuse a card with no file.

## How we know it worked
- **It draws the made-up clinic truthfully**: the first page shows the parts the clinic really has, and says plainly which parts it does not have.
- **The cards tell the truth**: any five cards, opened, lead to a file that exists and does what the card says.
- **It catches a planted wrong**: a made-up key put into a copy of the clinic's frontend gets ATTENTION with the file and the line, and its letters stay hidden.
  - Changed 2026-12-07: this check → removed, parked with M6. The tool hides recognized key and password values in the real lines a panel shows.
  - Changed 2026-12-09: A key's letters still stay hidden in the real lines a panel shows. → The tool hides recognized key and password values in the real lines a panel shows.
- **A clean project stays clean**: no wrong things means no red and no second page.
  - Changed 2026-12-07: this check → removed, parked with M6.
- **You point, the agent finds**: the owner points at one card and says "something is wrong here", and the agent opens the right file the first time.
- **It shows what changed**: after one line of the code is changed, the old diagram names the boxes that read it, marks them orange, and still draws everything else.
- **The pen leads the eye**: someone who knows nothing about code opens a marked diagram, follows the numbers from "Start here", and can point at the changed line and say what it read before.
- **It opens on a phone**: the HTML opens and scrolls on an iPhone, and the cards open their panels, with no JavaScript.

## Dates and budget
- **Dates:** None: no date.
- **Budget:** None: no budget.
