# Code Diagram

Code Diagram draws how one part of a project works. Open its HTML file and select a card to see a plain explanation, the source file and the numbered lines behind it. The diagram works offline and carries its own font.

## Draw a page

From this repository, use Node.js 20 or later. Write the ordered cards in the [card list format](docs/card-list.md), then run the drawing tool with the project folder, the list and a new output filename.

```sh
node src/draw.mjs "/path/to/project" "/path/to/cards.json" "/path/to/diagram.html"
```

Choose an existing output folder and a fresh filename. If the list has problems, the tool numbers the reasons and leaves the output alone. A valid list produces one Dark and Clean diagram.

The tool copies the selected lines with their original numbers. It replaces recognized secrets with `[hidden]` and adds a note to each panel whose source lines were masked. A secret stored only under an ordinary name with no recognizable key shape stays visible, so check the panels before sharing the diagram. This file contains lines of your code. Share it only with people who may see them.

Run the tool’s tests with `node --test`. Tested on a Mac only.

The [requirements](docs/prd.md), [technical design](docs/trd.md), [visual design](DESIGN.md), [security rules](docs/security.md), [workflow](docs/workflow/) and [build plan](docs/plan.md) describe the full skill and its remaining steps.
