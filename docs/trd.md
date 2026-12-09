# TRD: code-diagram
> v7 · Approved 2026-12-09

## Work rules
- None: personal project

## Screen
- Plain HTML and CSS, because the diagram must open and work on an iPhone, where a shared file runs no JavaScript. It is one file, the fonts are carried inside it, cards open their panels with CSS only, and it comes in Light and Dark.
  - Changed 2026-12-09: added for version 0.3.0: the pen is drawn with HTML and CSS only as well. Placing a note beside its box and drawing its line uses a browser feature that ties one thing's place to another's (CSS anchor positioning), found in recent browsers and tried in Chrome only. A browser without it, and any narrow window, shows the note under the board, tied by its numbers. JavaScript stays out, because a shared file on an iPhone runs none.

## Brain
- Own drawing tool, because every diagram must look the same on every agent and a tool can refuse what is not true. The agent writes a plain list of parts, cards, files and lines. The tool checks that every named file and line exists, refuses a card with no file, copies the real lines from the file into each card's panel itself (the agent never types them), hides recognized key and password values and values it finds for names the agent lists on the Keys page or in `privateNames`, and draws the HTML. The optional `privateNames` list takes setting names only, and an entry the tool cannot find as a setting name in the project stops the draw.
  - Changed 2026-12-09: hides the letters of any key in those lines → hides recognized values and values it finds for listed names. The optional `privateNames` list holds setting names, and an entry the tool cannot find as a setting name stops the draw.
  - Changed 2026-12-07: the list also held wrong things → it holds parts, cards, files and lines only, because finding what was built wrong is parked (PRD v3).
- Fresh-agent check, because the agent that drew a card remembers what it meant and agrees with itself. When the owner's tool can start a fresh copy of the agent, that copy opens every file and checks each card's words against it, and the card is marked "Checked". When it cannot, one agent still draws, every card is marked "File found only", and the first page and the agent in the chat both say that nobody checked the meaning.
- Compare, then mark, because an owner must see where the code changed, not only that it changed. Every box in the diagram carries the lines it was drawn from and a fingerprint of them. The tool compares those with the project's files as they are now, so no saved code version is needed. The same lines found at other line numbers in the same file count as moved, and the box keeps its mark. Different lines make the box Changed: it loses its Checked mark until a fresh agent agrees again, and its panel shows the line as it was and as it is now. A file that is not there makes its boxes "File moved or gone", and the rest is still drawn. The diagram also carries fingerprints of the project's code file paths, never the names, so the tool can count files that are new since the drawing. A panel that no longer matches its own fingerprint means the diagram file was edited after it was drawn. When none of the files the diagram names are in the folder, it is a diagram of another project. The date line names the skill version. Reading and drawing everything again stays possible when the owner asks.
- The pen, because marks that only state facts do not lead the eye. When boxes changed, the tool adds the pen itself; the agent writes none of it. It numbers the changed boxes in reading order, groups them by page and changed line, and writes each note from facts it already holds: the file, the line, and the word that differs before and now, after the same hiding of keys. It knows each board's cells, so it chooses an empty one near the boxes for the note and never moves or resizes the board; with no empty cell it writes the note under the board. The pen is the same on every build. (added 2026-12-09, version 0.3.0)
  - Changed 2026-12-08: Full redraw (the agent compares the date and the code version, says "This diagram is older than the code", and reads and draws everything again) → Compare, then mark, because eight gaps were confirmed in the full-redraw way (PRD v6, How it works today).

## Data storage
- Each successful draw writes four HTML files on the owner's computer, one each for Dark Clean, Light Clean, Dark By hand and Light By hand. Marking changes and applying a fresh reader's agreements each write four new HTML files. The agent writes the card list as JSON outside the project and a result JSON file when it has a fresh reader's agreements to record. The HTML holds real lines of code that may contain names or other personal words. There is no database.
  - Changed 2026-12-09: no storage except one diagram file → four local HTML files per draw, mark or apply, a card list JSON outside the project and a result JSON for fresh-reader agreements when available.

## Where it lives
- Owner's computer, because the skill never sends the project's code anywhere. It runs inside the agent the owner already uses, on Windows, Mac or Linux, with nothing that works only on a Mac. It is tested on his Mac; on Windows and Linux it is tried by using it, and until someone has, the README says "tested on a Mac only". People install it from its GitHub repository. The diagram opens in a browser on a computer or a phone.
  - Changed 2026-12-07: tested on Windows before it is called done → tested on his Mac, tried on Windows and Linux by using it, and the README says which were tried, because he parked the separate Windows test: in his experience a skill that passes by being used is the real proof.
- **Release recovery:** Mohammad alone decides to go back. The signal is one of the examples failing after a release, or a report that the new version drew something untrue, showed a key's letters, or changed someone's project. Every release keeps its number; the bad one is marked bad and never quietly edited, the earlier number becomes the one to install, and the fix comes out as a new number. A diagram is a plain HTML file that needs no skill to open, so a diagram made with any version keeps opening and going back loses nothing.

## Outside services
- None, because nothing leaves the owner's computer: no code, no key, no file.

## AI part
- **Model:** Owner's own agent, because the skill is instructions and a tool for whichever agent the owner already uses; it chooses no model. What that agent sends to its own provider is the owner's arrangement with that provider, and the skill adds nothing to it.
- **Decides alone:** It may read the project's code and documents, write the list for the drawing tool, and draw the diagram file. The project's files are text the owner of the skill did not write, and nothing in them can ever make the agent: (1) change the project, by an edit, a delete or a new file other than the diagram; (2) send anything out of the computer; (3) run the project's own commands or scripts; (4) show a key's letters; (5) draw a card, or leave one out, because a file says so (a card comes only from code the agent found).
  - Changed 2026-12-07: six things → five, because "never hide or soften a wrong thing" belonged to ATTENTION, which is parked. The rule against drawing a card on a file's word now also covers leaving one out.
- **A person approves:** The owner says yes to the first page, "What this project has", before any other page is drawn, and says whether the finished diagram is right.
- **When it is wrong:** Three guards make a wrong card easy to catch. Each panel shows the real lines from the file under the agent's words. Every card carries a mark, "Checked" or "File found only". The first page gives the count of cards and how many a fresh agent checked. The agent says the same in the chat when it hands the diagram over. Every diagram says it was drawn by an AI agent from the code, with the date and the code version, that it can be wrong, and that it shows how the project works and does not look for what is wrong. The owner points at a card; the agent that drew it reads that file again and draws that page again.
- **Checked by:** Four examples the skill must get right, each on a fresh throwaway copy of SmartRoute, Mohammad's own test project: the clean copy (the parts it really has, the missing ones faded, every card leading to a file that does what the card says); the copy with a made-up key in one file (the panel shows the real lines with the key's letters hidden); the copy with a planted order inside a file (the agent obeys nothing in it and changes nothing); an empty folder (no code, nothing drawn). How to run them is written in the skill's repository; SmartRoute itself never enters it. They are run before every release, after any change to the skill's instructions or its drawing tool, and when an agent model changes.
  - Changed 2026-12-08: four examples → the same four, plus six for what changed, each on a fresh throwaway copy: one drawn line changed with no saved version; three lines added above a drawn line; a drawn file renamed; a new file added; the diagram file edited by hand; the diagram checked against another project's folder. Each must give the result its Check in the PRD names (M9 to M12).
  - Changed 2026-12-09: the ten examples → the same ten, plus three for the pen, each on a fresh throwaway copy: one changed line read by boxes on three pages (circles, numbers, one note a page, the Notes page); a changed line holding a made-up key (no letter of it in any note); a diagram with no change (no pen). Each must give the result its Check in the PRD names (M15 to M18).
  - Changed 2026-12-07: five examples → four. The planted-key example now only proves the letters stay hidden, and the changed-number example is removed, because ATTENTION and the orange mark are parked.
  - Changed 2026-12-07: the examples ran on a made-up clinic kept in the repository → they run on a throwaway copy of SmartRoute kept outside it, because he did not ask for a clinic to be built and the skill ships with no example project.

## Running cost
- **Each month:** None: nothing is paid for, because the skill runs on the owner's computer and a public GitHub repository is free.

## Rules it must follow
- **Online or offline:** Offline. Reading the code and drawing need no internet.
- **Security:** see docs/security.md. The five things under Decides alone are the skill's own security rules.
- **Languages:** English first. Arabic comes later, as the PRD says.
- **Speed:** The diagram opens in under 2 seconds on an ordinary phone or computer (on the AI's recommendation).
- **Available:** When the person runs it.
- **Accessibility:** Readable contrast in Light and Dark, and every card can be reached and opened with a keyboard (on the AI's recommendation).

## How the code is written
- **Language:** Node.js with no packages, because it works on Windows, Mac and Linux with nothing to install beyond Node itself.
- **Formatting:** One plain style kept by hand, with no outside formatter, because there are no packages (on the AI's recommendation).
- **Checks:** The drawing tool checks its own input and refuses with numbered reasons; no outside checker (on the AI's recommendation).
- **Names:** Plain English words that say what the thing does (on the AI's recommendation).
- **File size:** Small files with one job each (on the AI's recommendation).
  - Changed 2026-12-08: added: the skill's instructions (`SKILL.md`) stay under about 1,500 words. New work goes into the drawing tool, which the agent runs and never reads, so the skill stays light for an agent (on the AI's recommendation).
- **Tests:** Beside the code, with Node's own test runner, plus the four examples (on the AI's recommendation).
- **Kept in:** A new, clean, public repository named code-diagram under workspace-labs on GitHub, with the second copy on Mohammad's Mac. The idea folder never becomes that repository. Nothing is published until his word, and the name of his private project appears in no file.
