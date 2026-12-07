# Code Diagram

Code Diagram shows an owner which parts a built project has. On the first page, “What this project has”, select a found part to read a plain explanation and the numbered lines behind it. A faded card means the project has no such part. The diagram works offline and carries its own font.

The agent asks where to save the diagram, shows the first page and waits for the owner's yes. If a part looks wrong, the agent reads the code again and draws a corrected first page. After approval, scroll through the parts the project has. The Frontend page shows which screens open each other, what they share and the address of each page. The Backend page follows a request through the decisions that can stop it, to what gets saved or sent back. The API doors, database sheets and links, and keys and their uses follow in the same file. Select a box or a screen arrow's words to open the source lines. [Agent instructions](skills/code-diagram/SKILL.md)

The last page, “End to end”, brings the main journeys together. Choose a journey to follow its arrows, or choose “Where it stops” to see the decisions that can end a request. Each compact card opens the source panel from its part page. The buttons work offline with JavaScript turned off.

At handover the agent asks “Do you want any part opened deeper?” Name a part to see the functions that do its work, grouped by file on a new page directly after it. Open a function to see its source. For a long function the panel gives its length and shows its opening lines. The new cards join the count at the top. The other cards keep their agreements.

## Draw a page

From this repository, use Node.js 20 or later. Write a first-page, single-part or scrolling list, then run the drawing tool with the project folder, the list and a new output filename. [List format](docs/card-list.md)

```sh
node src/draw.mjs "/path/to/project" "/path/to/cards.json" "/path/to/diagram.html"
```

Choose an existing output folder and a fresh filename. If the list has problems, the tool numbers the reasons and leaves the output alone. One run writes four files side by side. With the name above these are `diagram.html` (Dark Clean), `diagram-light-clean.html`, `diagram-dark-by-hand.html` and `diagram-light-by-hand.html`. Choose a new name if any of the four already exists. Keep the files together to switch between them. Each file opens on its own, with its font inside.

In the title bar, **Dark · Light** changes the colour and **Clean · By hand** changes the strokes and lettering. Each switch opens the chosen look at the top. All four contain the same pages, source lines and check results.

The strip under the title tells you how many cards a fresh agent checked. Select any card to read the lines behind it. FILE FOUND ONLY means the tool confirmed the file and line range exist. CHECKED records the drawing agent's report that a fresh agent opened those lines and agreed with the card's words. The tool cannot prove that the reading took place. A compact card on End to end shares its original's mark and counts once.

An earlier list still draws. Without a check result, all its source-backed cards say FILE FOUND ONLY. To include agreements, add the result file as the last argument. [Result format](docs/card-list.md#the-fresh-readers-result)

```sh
node src/draw.mjs "/path/to/project" "/path/to/cards.json" "/path/to/final.html" "/path/to/result.json"
```

Under the title, the diagram shows the day it was drawn and the project's short Git commit name. It says when the project also had changes outside that commit. In a project with no saved versions, it shows the date and explains why there is no version. The tool reads these facts itself. Keep the list and diagram outside the project so saving them does not count as a project change.

The tool copies the selected lines with their original numbers. It replaces recognized secrets with `[hidden]` and adds a note to each panel whose source lines were masked. A secret stored only under an ordinary name with no recognizable key shape stays visible, so check the panels before sharing the diagram. This file contains lines of your code. Share it only with people who may see them.

## Check an existing diagram

```sh
node src/draw.mjs --check "/path/to/project" "/path/to/diagram.html"
```

The tool prints one sentence. It confirms a match when the saved commit is the same and Git saw no unsaved changes on either reading. A different commit or a change between clean and unsaved means the diagram is older. If the commit is the same and both readings have unsaved changes, the tool cannot confirm whether they were the same edits. For an older or unconfirmed diagram, the agent says “This diagram is older than the code.” and reads the code again to redraw every page.

A diagram made before this feature, or one without a readable code version, cannot be compared. If checking the files would require running a project's Git helper, the diagram shows the commit when available and says that unsaved changes could not be checked.

Run the tool’s tests with `node --test`. Set `BROWSER_BIN` to the path of an installed Chromium or Google Chrome executable to check the screen arrows and End to end at 1512 px and 390 px, and to check the four looks, phone layout, keyboard navigation and colour contrast. Tested on a Mac only.

The [requirements](docs/prd.md), [technical design](docs/trd.md), [visual design](DESIGN.md), [security rules](docs/security.md), [workflow](docs/workflow/) and [build plan](docs/plan.md) describe the full skill and its remaining steps.
