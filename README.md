# Code Diagram

Code Diagram shows an owner which parts a built project has. On the first page, “What this project has”, select a found part to read a plain explanation and the numbered lines behind it. A faded card means the project has no such part. The diagram works offline and carries its own font.

The agent asks where to save the diagram, shows the first page and waits for the owner's yes. If a part looks wrong, the agent reads the code again and draws a corrected first page. After approval, scroll through the parts the project has. The Frontend page shows which screens open each other, what they share and the address of each page. The Backend page follows a request through the decisions that can stop it, to what gets saved or sent back. The API doors, database sheets and links, and keys and their uses follow in the same file. Select a box or a screen arrow's words to open the source lines. [Agent instructions](skills/code-diagram/SKILL.md)

The last page, “End to end”, brings the main journeys together. Choose a journey to follow its arrows, or choose “Where it stops” to see the decisions that can end a request. Each compact card opens the source panel from its part page. The buttons work offline with JavaScript turned off.

## Draw a page

From this repository, use Node.js 20 or later. Write a first-page, single-part or scrolling list, then run the drawing tool with the project folder, the list and a new output filename. [List format](docs/card-list.md)

```sh
node src/draw.mjs "/path/to/project" "/path/to/cards.json" "/path/to/diagram.html"
```

Choose an existing output folder and a fresh filename. If the list has problems, the tool numbers the reasons and leaves the output alone. A valid list produces one Dark and Clean diagram.

The tool copies the selected lines with their original numbers. It replaces recognized secrets with `[hidden]` and adds a note to each panel whose source lines were masked. A secret stored only under an ordinary name with no recognizable key shape stays visible, so check the panels before sharing the diagram. This file contains lines of your code. Share it only with people who may see them.

Run the tool’s tests with `node --test`. To include the screen-arrow and End to end checks in a real browser at 1512 px and 390 px, set `BROWSER_BIN` to the path of an installed Chromium or Google Chrome executable. Tested on a Mac only.

The [requirements](docs/prd.md), [technical design](docs/trd.md), [visual design](DESIGN.md), [security rules](docs/security.md), [workflow](docs/workflow/) and [build plan](docs/plan.md) describe the full skill and its remaining steps.
