# PRD: code-diagram
> v5 · Approved 2026-12-08

## What it is
code-diagram is a public skill for AI agents. For a project that is already built, the agent reads the code and draws how the project works inside, as one scrolling HTML page: every part of the project on its own page, and the last page showing everything end to end. It also marks where the documents disagree with the code, and where something was built wrong, with the evidence and how to fix it.
- Changed 2026-12-07: it also marks where the documents disagree with the code and where something was built wrong → it only shows how the project works, read from the code. Finding problems is parked, maybe as its own skill, because a diagram and a checker are different promises, and a checker needs many tests on real projects.

## The picture
- **Product**: code-diagram
- **The owner**: in their AI agent, then in a browser
  - M1: Answers its questions
  - M3: Says yes to the first page
  - M4: Scrolls every part
  - M6: Parked: reads what is wrong
  - M8: Asks for a part deeper
- **A buyer or developer**: in a browser
  - M2: Finds the file behind a card
  - M4: Scrolls every part
  - M5: Parked: documents disagree
  - M7: Trusts a checked diagram

## Why
Today a project has its workflow, which shows how the work runs, but nothing shows how the app works inside the code. The only way to explain a project is by talking. A year later, when something looks wrong, the owner has nothing to point at and nothing to show the agent. A buyer's IT people ask "how does the backend work?" and there is no page that answers. And when an agent builds something the wrong way, such as a key inside the frontend or no backend at all, an owner who never studied software cannot see it.
- Changed 2026-12-07: the last sentence stays true as a need, but this skill no longer answers it: finding what was built wrong is parked.

## Who it's for
- **The owner who never studied software**: to understand their own project, to point at the place where something is wrong, and to show instead of explain.
- **A buyer, or a developer taking over**: to see how the project works inside before reading any code. The deep parts (data, keys) are handed over only when the owner decides.

## How it works today
1. The owner asks the agent how the project works, and the agent answers in words in the chat.
2. The owner cannot check the answer, cannot keep it, and cannot point at a part of it later.

## How it will work
1. The owner asks for a code diagram. The agent checks the project is built, then asks how the diagram should be made.
2. The agent reads the code and finds the parts the project really has.
3. The agent shows the first page, "What this project has", and the owner says yes or points at what is wrong.
4. The agent draws every page. A second agent checks the diagram against the code.
   - Changed 2026-12-07: a second agent checks → a fresh copy of the agent checks when the owner's tool can start one; one agent is enough, see M7.
5. The agent hands the diagram to the owner and says what nobody checked.
6. The owner scrolls it, clicks any card, and can ask for any part deeper.

## Who decides
- **Owner**: Mohammad, alone.

## What it must do
- Changed 2026-12-07: in every Check below, and under How we know it worked, "the clinic" and "the made-up clinic" → a throwaway copy of SmartRoute, Mohammad's own test project, with made-up keys. No example project is built for the skill and none ships with it, because he did not ask for a website and does not want one: the skill shows only a code diagram.
- **M1.** The owner can ask for a code diagram; the agent refuses a project with no code, and asks its questions before reading anything.
  - Check: ask for a code diagram in an empty folder; the agent says there is no code to read and draws nothing. Ask again in the made-up clinic project; it asks its questions first.
- **M2.** Every card on the diagram is tied to a real file in the project. What the agent cannot find in the code, it does not draw.
  - Check: pick any five cards on the clinic's diagram and open the file each one names; every file exists and does what the card says.
- **M3.** The owner can see the first page, "What this project has", before anything else is drawn: one card for each part found, a faded card for a part the project does not have, and the agent waits for the owner's yes.
  - Check: run it on the clinic; only the first page is shown, it lists the parts the clinic really has and fades the ones it does not, and nothing more is drawn until the owner says yes.
- **M4.** The owner can scroll one HTML file where every part of the project has its own page (Frontend, Backend, API, Database, Keys and secrets), with End to end as the last page, and click any card to read about it in a panel.
  - Check: open the clinic's diagram; scroll from the first page to End to end without pressing any page button, and click three cards; each opens its panel under the title bar.
- **M5.** The owner can see where the project's documents disagree with the code, as an orange mark that says both sides.
  - Check: in a copy of the clinic, change one number in a document so it no longer matches the code; the diagram shows an orange mark on that card naming both numbers.
  - Changed 2026-12-07: must do → parked, under Later, because comparing documents with code is a kind of finding problems, and code-diagram does one job: how the app works, read from the code.
- **M6.** The owner can see what was built wrong. The first version looks for four things: a key or password in the frontend or in git, a door with no check, a frontend that talks straight to the database or an outside service, and a rule checked only on the screen. Each one gets a red line and the word ATTENTION on its place, a panel with what is wrong, the evidence, what it should be and what to do, and a place on the second page, which collects every wrong thing with how to fix it. No evidence, no ATTENTION.
  - Check: in a copy of the clinic, put a made-up key in the frontend; the diagram shows ATTENTION on it with the file and the line, the second page lists it with the steps to fix it, and the key's own letters are hidden. Run it on the clean clinic; there is no red and no second page.
  - Changed 2026-12-07: must do → parked, under Later and maybe as its own skill, because finding what was built wrong needs many tests on real projects, and a missed or false ATTENTION would cost the diagram its trust.
- **M7.** A second agent, which did not draw the diagram, checks it against the code before the owner sees it, and the first agent corrects what is not true.
  - Check: put one wrong file name into a drawn diagram by hand; the second agent reports that card, and the corrected diagram names the right file.
  - Changed 2026-12-07: a second agent always checks → one agent is enough to get a diagram; a fresh copy of the agent checks whenever the owner's tool can start one. Every card is marked "Checked" or "File found only", each panel shows the real lines from the file, the first page gives the count of checked cards, and the agent says in the chat whether a fresh agent checked, because people trust what an AI agent draws and the diagram must never look more certain than it is.
- **M8.** The diagram carries the date and the version of the code it was read from, and the owner can ask for any part to be opened deeper.
  - Check: the clinic's diagram shows the date and the code version at the top. Ask for the Database part deeper; that part is drawn again down to its functions.

## What it will NOT do
- It never changes the project's code. It shows what is wrong and how to fix it; fixing is a separate job.
- It is not a full security test. It looks for the four things in M6, and the diagram says so in one line, so nobody reads "no red" as "safe".
  - Changed 2026-12-07: it looks for the four things in M6 → it does not look for what is wrong at all. It shows how the project works, and the diagram says so in one line, so nobody reads a diagram as "safe".
- It does not draw a project that is not built. No code, no diagram.
- It never shows a secret: only a key's name and where it lives, never its letters.
- It never draws a guess.
- It never sends the project's code anywhere. It reads on the owner's computer and makes a file on the owner's computer.

## Later
- Arabic, for the HTML: plain words in Arabic, names from the screen and the code in English. The agent then asks "Arabic or English?".
  - Changed 2026-12-08: for the HTML and the book → for the HTML only.
- Dropped 2026-12-08: the book (a PDF in A4 and A5). The diagram is read by pressing its cards, and a PDF cannot be pressed, so code-diagram stays HTML only.
- The other pages: sign-in and who can open what, outside services, background jobs, files and storage, and how the project gets to the user.
- More built-wrong things to look for, added one at a time.
  - Changed 2026-12-07: parked together with M6.
- Parked 2026-12-07: finding what was built wrong (the ATTENTION mark, its panel with the evidence and the steps, and the four things to look for). Its design is approved and saved. It may become its own skill, and must first be checked against the skills that already look for problems.
- Parked 2026-12-07: the orange mark where the documents disagree with the code.

## Assumptions and risks
- **Assumption:** the agent can read all of the project's code and its documents.
- **Assumption:** a second agent is available to check the diagram.
- **Assumption:** a small made-up clinic project with real code exists, as the public example and as the test.
  - Changed 2026-12-07: a made-up clinic project → a throwaway copy of SmartRoute for the test, and no public example, because he did not ask for a clinic to be built. The clinic that was built is removed.
- **Risk:** the agent misreads the code and draws something untrue. The second agent's check (M7) and the file behind every card (M2) are the guard.
- **Risk:** a very large project may be too big to read in one go.
- **Risk:** people may mistake the diagram for a security check.
- TBD: what the skill does when no second agent is available. Decided when the TRD is written.
  - Changed 2026-12-07: TBD → it still draws, marks every card "File found only", and says on the first page and in the chat that nobody checked the meaning, because one agent must be enough to get a diagram.
- TBD: when the code changes later, whether the whole diagram is drawn again or only the changed part. Decided when the TRD is written.
  - Changed 2026-12-07: TBD → the whole diagram is drawn again in the first version; only the changed part comes later, because the first version must stay simple.
- TBD: whether the skill carries its own drawing tool, or the agent writes the pages each time. Decided when the TRD is written.
  - Changed 2026-12-07: TBD → the skill carries its own drawing tool, because every diagram must look the same and a tool can refuse a card with no file.

## How we know it worked
- **It draws the made-up clinic truthfully**: the first page shows the parts the clinic really has, and says plainly which parts it does not have.
- **The cards tell the truth**: any five cards, opened, lead to a file that exists and does what the card says.
- **It catches a planted wrong**: a made-up key put into a copy of the clinic's frontend gets ATTENTION with the file and the line, and its letters stay hidden.
  - Changed 2026-12-07: this check → removed, parked with M6. A key's letters still stay hidden in the real lines a panel shows.
- **A clean project stays clean**: no wrong things means no red and no second page.
  - Changed 2026-12-07: this check → removed, parked with M6.
- **You point, the agent finds**: the owner points at one card and says "something is wrong here", and the agent opens the right file the first time.
- **It opens on a phone**: the HTML opens and scrolls on an iPhone, and the cards open their panels, with no JavaScript.

## Dates and budget
- **Dates:** None: no date.
- **Budget:** None: no budget.
