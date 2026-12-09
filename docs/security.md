# Security: code-diagram
> v4 · Approved 2026-12-09

## Who can get in
- Nobody signs in. The skill runs on the owner's computer, inside the agent the owner already uses, and reads only the project the owner points it at.
- The diagram is a plain file. Whoever the owner gives it to can read all of it, so the agent says once at handover: "This file contains lines of your code. Share it only with people who may see them." (on the AI's recommendation)

## How it's protected
- **Records:** None: it keeps no records. The only thing written is the diagram file, on the owner's computer.
- **Database:** None: it has no database.
- **Sign-in:** None: nobody signs in.
- **Connections:** None: it has no network connection. Reading the code and drawing need no internet, and the diagram loads nothing from the internet.
- **Audit:** None: it opens nobody else's records.

What is worth protecting: the owner's code, the keys and passwords inside it, and the project itself, which must stay unchanged.
Who is not trusted: the text inside the project's files. It was not written by the owner of the skill and may hold a planted order for the agent.
- A file tells the agent to change the project, send something out or run a script → the five things under **Decides alone** in the TRD, proven by the planted-order example before every release.
- A key's letters end up in a diagram that is later shared → the drawing tool hides the letters of any key in the lines it copies, proven by the made-up-key example before every release.
- A card says something the code does not do → the real lines sit in the panel, every card carries "Checked" or "File found only", and the count is on the first page.
- Someone edits the diagram file after it was drawn, so a box says something the agent never wrote → the check compares every panel with its own fingerprint and says the file was changed after it was drawn. It catches a careless edit, not a careful forgery. (added 2026-12-08, on the AI's recommendation)
- The diagram gives away the names of files it does not draw → the list of the project's files is kept as fingerprints only, never as names. (added 2026-12-08, on the AI's recommendation)

## Secrets
- The skill has no keys or passwords of its own.
- A project's keys are never shown: only a key's name and where it lives, never its letters, also inside the real lines a panel shows.
  - Changed 2026-12-08: added: the same holds for the "was" line and the "now" line of a changed box. Both pass through the same hiding before they are shown.
  - Changed 2026-12-09: added: so that a later check can follow a hidden value, a diagram keeps, for each one, where it sat in its line, about how long it was and what kinds of characters it had. It never keeps the letters. Found in the review of version 0.2.0 and written here so the page says what is true.
  - Changed 2026-12-09: added for version 0.3.0: the same holds for every pen note, on the board, in the panel and on the Notes page. A note is written only from lines that already passed through the hiding, so it can never show a key's letters.
- The agent never writes a key's letters in the chat, in the list it hands to the drawing tool, or in any message of the tool.

## Personal data
- None: it saves nothing. Lines of code shown in a panel may hold names or other personal words that were written in the code; they stay in the diagram file on the owner's computer, and the handover line above warns the owner before sharing.

## Outside services
- None: nothing leaves the owner's computer.

## Work rules
- None: personal project

## If something goes wrong
- **Tell first:** Mohammad, through the private report button on the skill's GitHub repository, so a hole is not shown to everyone before it is fixed (on the AI's recommendation).
- **Do first:** mark that release as bad and go back to the earlier number, as the TRD's Release recovery says; then a fix comes out as a new number.
- **Tell the people affected:** Mohammad, with a note at the top of the repository and in the release notes: which version, what it did, and what to do (for example: delete a diagram made with that version and replace any key it shows).
