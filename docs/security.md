# Security: code-diagram
> v5 · Approved 2026-12-09

## Who can get in
- Nobody signs in. The skill runs on the owner's computer, inside the agent the owner already uses, and reads only the project the owner points it at.
- The diagram is a plain file. Whoever the owner gives it to can read all of it, so the agent says once at handover: "This file contains lines of your code. Share it only with people who may see them." (on the AI's recommendation)

## How it's protected
- **Records:** Each successful draw writes four HTML files on the owner's computer, one each for Dark Clean, Light Clean, Dark By hand and Light By hand. Marking changes and applying a fresh reader's agreements each write four new HTML files. The agent writes a card list JSON outside the project and a result JSON file when it has a fresh reader's agreements to record.
  - Changed 2026-12-09: no records except one diagram file → four local HTML files per draw, mark or apply, a card list JSON outside the project and a result JSON for fresh-reader agreements when available.
- **Database:** None: it has no database.
- **Sign-in:** None: nobody signs in.
- **Connections:** None: it has no network connection. Reading the code and drawing need no internet, and the diagram loads nothing from the internet.
- **Audit:** None: it opens nobody else's records.

What is worth protecting: the owner's code, the keys and passwords inside it, and the project itself, which must stay unchanged.
Who is not trusted: the text inside the project's files. It was not written by the owner of the skill and may hold a planted order for the agent.
- A file tells the agent to change the project, send something out or run a script → the five things under **Decides alone** in the TRD, proven by the planted-order example before every release.
- A key's letters end up in a diagram that is later shared → the drawing tool hides values it recognizes as keys or passwords in the lines it copies. The made-up-key example checks this before every release.
  - Changed 2026-12-09: hides the letters of any key in the lines it copies → hides values it recognizes as keys or passwords, checked with a made-up key.
- A card says something the code does not do → the real lines sit in the panel, every card carries "Checked" or "File found only", and the count is on the first page.
- Someone edits the diagram file after it was drawn, so a box says something the agent never wrote → the check compares every panel with its own fingerprint and says the file was changed after it was drawn. It catches a careless edit, not a careful forgery. (added 2026-12-08, on the AI's recommendation)
- The diagram gives away the names of files it does not draw → the list of the project's files is kept as fingerprints only, never as names. (added 2026-12-08, on the AI's recommendation)

## Secrets
- The skill has no keys or passwords of its own.
- In the lines a panel shows, the tool hides recognized key and password values and values it finds for names the agent lists on the Keys page or supplies early in `privateNames`, even for ordinary setting names. A value under an unlisted name or written in an unfamiliar way can still show, so read the panels before sharing.
  - Changed 2026-12-09: A project's keys are never shown → the tool hides recognized values and values it finds for listed names, including ordinary names in `privateNames`. Read the panels before sharing.
  - Changed 2026-12-08: added: the same holds for the "was" line and the "now" line of a changed box. Both pass through the same hiding before they are shown.
  - Changed 2026-12-09: added: so that a later check can follow a hidden value, a diagram keeps, for each one, where it sat in its line, about how long it was and what kinds of characters it had. This record never keeps the letters of a hidden value. Found in the review of version 0.2.0 and written here so the page says what is true.
  - Changed 2026-12-09: It never keeps the letters. → This record never keeps the letters of a hidden value.
  - Changed 2026-12-09: added for version 0.3.0: the same masking applies to every pen note, on the board, in the panel and on the Notes page. A note is written from lines that already passed through the hiding. A value the tool missed can still appear in the note.
  - Changed 2026-12-09: so it can never show a key's letters → a value the tool missed can still appear in the note.
- The agent never writes a key's letters in the chat, in the list it hands to the drawing tool, or in any message of the tool.

## Personal data
- The diagram saves real lines of code in its four HTML files on the owner's computer. Those lines may hold names or other personal words that were written in the code. The handover line above warns the owner before sharing.
  - Changed 2026-12-09: None: it saves nothing. → The four HTML files save lines of code that may hold names or other personal words.

## Outside services
- None: nothing leaves the owner's computer.

## Work rules
- None: personal project

## If something goes wrong
- **Tell first:** Mohammad, through the private report button on the skill's GitHub repository, so a hole is not shown to everyone before it is fixed (on the AI's recommendation).
- **Do first:** mark that release as bad and go back to the earlier number, as the TRD's Release recovery says; then a fix comes out as a new number.
- **Tell the people affected:** Mohammad, with a note at the top of the repository and in the release notes: which version, what it did, and what to do (for example: delete a diagram made with that version and replace any key it shows).
