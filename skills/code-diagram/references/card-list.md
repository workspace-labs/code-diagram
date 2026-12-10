# Write a card list

> Draft

Save a UTF-8 JSON object with a `project` name. Use `overview` for “What this project has”, or `part` for a single part. After the owner approves the overview, keep it and add `pages` to draw one scrolling file.

## Contents

- [What this project has](#what-this-project-has)
- [One part](#one-part)
- [The scrolling list](#the-scrolling-list)
  - [Frontend](#frontend)
  - [Backend](#backend)
  - [API](#api)
  - [Database](#database)
  - [Keys and secrets](#keys-and-secrets)
  - [Part board choices](#part-board-choices)
  - [End to end](#end-to-end)
  - [Readable sizes](#readable-sizes)
- [Open a part deeper](#open-a-part-deeper)
- [Source evidence for all formats](#source-evidence-for-all-formats)
- [The fresh reader's result](#the-fresh-readers-result)
- [Checking changed boxes again](#checking-changed-boxes-again)

## What this project has

List each of the five titles exactly once. The tool displays them in the order below, even if the list arrives in another order. Replace the sample description, file and line numbers with evidence from the project.

```json
{
  "project": "Project name",
  "overview": {
    "cards": [
      {
        "title": "Frontend",
        "status": "found",
        "description": "The screen shows the tasks due today.",
        "file": "screens/today.js",
        "startLine": 4,
        "endLine": 7
      },
      { "title": "Backend", "status": "missing" },
      { "title": "API", "status": "missing" },
      { "title": "Database", "status": "missing" },
      { "title": "Keys and secrets", "status": "missing" }
    ]
  }
}
```

For a found part, give one plain sentence about what the cited lines do in this project. The tool reads those lines and creates the panel. For a missing part, supply only its title and status. The tool writes the absence sentence and draws a faded card with no link. Other part names, duplicate or omitted parts, and found cards without valid evidence produce numbered reasons.

Before drawing, put any setting names you judged private during the first read in the optional top-level `privateNames` array, for example `"privateNames": ["ordinarySetting"]`. Use up to 30 unique names with the [Keys and secrets title syntax](#keys-and-secrets). Never put the value in the list. This field works with overview, part and scrolling lists, and combines with the names in `pages.keys`.

## One part

Give `part` a `name` and a nonempty `cards` array, ordered the way the reader should follow the drawing.

```json
{
  "project": "Project name",
  "part": {
    "name": "Part name",
    "cards": [
      {
        "title": "What happens here",
        "file": "folder/file.txt",
        "startLine": 1,
        "endLine": 3,
        "description": "Explain what those lines do in one or two plain sentences."
      }
    ]
  }
}
```

## The scrolling list

After approval, add one property to `pages` for each part marked `found`. Omit faded parts. The reading order is Frontend, Backend, API, Database, Keys and secrets. The numbers close up around missing parts. An overview on its own still draws the first page. Earlier scrolling lists with neither `frontend` nor `backend` keep their original pages and numbering.

Each proof contains exactly a project-relative `file`, a `startLine` and an `endLine`. Every Frontend entry and Backend box needs its own proof. On the API, Database and Keys pages, the boxes within a row or sheet can inherit its proof. The filenames and numbers below illustrate the format. Substitute actual evidence when writing a list.

### Frontend

Give `pages.frontend` four lists. Put the landing screen first in `screens`. Give each screen a unique text `id`, its visible `title`, a plain `description` and a `proof`. An arrow joins two screen IDs in opening order. Its optional `label` can name the action. Select the small mark on its words to see the lines that open the destination.

`shared` holds the pieces used on several screens, each with a title, description and proof. In `pages`, add an `address` to those same fields and keep route declaration or menu order. An empty list is allowed for arrows, shared pieces or page addresses.

```json
{
  "screens": [
    { "id": "start", "title": "Colours", "description": "Browse the saved colours.", "proof": { "file": "screens.js", "startLine": 1, "endLine": 4 } },
    { "id": "edit", "title": "Edit colour", "description": "Change the selected shade.", "proof": { "file": "screens.js", "startLine": 8, "endLine": 11 } }
  ],
  "arrows": [
    { "from": "start", "to": "edit", "label": "Edit colour", "proof": { "file": "screens.js", "startLine": 3, "endLine": 4 } }
  ],
  "shared": [
    { "title": "Colour menu", "description": "Both screens show the colour menu.", "proof": { "file": "screens.js", "startLine": 12, "endLine": 16 } }
  ],
  "pages": [
    { "address": "/", "title": "Colours", "description": "Browse the saved colours.", "proof": { "file": "routes.js", "startLine": 1, "endLine": 1 } },
    { "address": "/edit", "title": "Edit colour", "description": "Change the selected shade.", "proof": { "file": "routes.js", "startLine": 2, "endLine": 2 } }
  ]
}
```

### Backend

Give `pages.backend` a list of boxes in `nodes` and a list of named `paths`. Every box takes a unique text `id`, a `kind` (step, question or end), a `title`, an optional `description` and a `proof`. Every question also needs a `no` stop with its own title and proof. Its description can explain why the request stops.

For each path, name the request, list the `steps` in execution order, and list the `ends` that the successful request reaches. After a question, the next step or end is the yes branch. Multiple ends show what the same request saves or sends back. When paths meet, reuse the same box IDs from their meeting point onward.

```json
{
  "nodes": [
    { "id": "read", "kind": "step", "title": "Read the colour", "proof": { "file": "read.js", "startLine": 1, "endLine": 2 } },
    { "id": "found", "kind": "question", "title": "Colour found?", "proof": { "file": "read.js", "startLine": 3, "endLine": 3 },
      "no": { "title": "Colour missing", "description": "The request ends here.", "proof": { "file": "read.js", "startLine": 4, "endLine": 4 } } },
    { "id": "reply", "kind": "end", "title": "Send the colour", "proof": { "file": "read.js", "startLine": 6, "endLine": 6 } }
  ],
  "paths": [{ "name": "Read a colour", "steps": ["read", "found"], "ends": ["reply"] }]
}
```

### API

Set `pages.api` to a list of doors. In `caller`, say who makes the request and whether sign-in is involved. Give the door's method and address in its title and a plain explanation in its description. When the framework generates the URL and the source proves only a callable name, use that name after the method and explain it. A checked door needs both a question and a refusal. For a door without a check, replace both with a `noCheck` box explaining what the code allows.

```json
{
  "proof": { "file": "doors.js", "startLine": 8, "endLine": 15 },
  "caller": { "title": "Signed-in reader" },
  "door": { "title": "GET /colours", "description": "Read the saved colours." },
  "check": {
    "title": "Can this reader see the palette?",
    "proof": { "file": "access.js", "startLine": 2, "endLine": 4 }
  },
  "returns": { "title": "The colours" },
  "refusal": { "title": "Access denied" }
}
```

### Database

Set `pages.database` to an object with `sheets` and `links`. Give each sheet its own text `id`. Its `name` appears on the card. Each column needs a name and a plain meaning. Add a proof to a column defined elsewhere. A link names two sheet IDs, points from `from` to `to`, and has its own label and proof. Use an empty `links` array when there are no relationships to draw.

```json
{
  "sheets": [
    {
      "id": "set", "name": "palettes",
      "proof": { "file": "schema.sql", "startLine": 1, "endLine": 3 },
      "columns": [{ "name": "id", "meaning": "Palette number" }]
    },
    {
      "id": "shade", "name": "colours",
      "proof": { "file": "schema.sql", "startLine": 5, "endLine": 8 },
      "columns": [{ "name": "palette_id", "meaning": "Palette this colour belongs to" }]
    }
  ],
  "links": [{
    "from": "shade", "to": "set", "label": "One palette · many colours",
    "proof": { "file": "schema.sql", "startLine": 6, "endLine": 6 }
  }]
}
```

### Keys and secrets

Set `pages.keys` to a list. In each row use the key's code name, the place it lives, and the part that uses it. The key title is an identifier starting with a letter or underscore. Following characters can include letters, digits, underscores, dots and hyphens. Never put the value in the list. Each box accepts `title`, optional `description` and optional `proof`.

```json
{
  "proof": { "file": "settings.js", "startLine": 4, "endLine": 4 },
  "key": { "title": "PALETTE_KEY" },
  "location": { "title": "Server settings" },
  "uses": {
    "title": "Colour importer",
    "proof": { "file": "import.js", "startLine": 9, "endLine": 12 }
  }
}
```

### Part board choices

The five part lists supply the evidence. Add an optional `boards` object inside `pages` to choose names, order and placement. Its keys are `frontend`, `backend`, `api`, `database` and `keys`. Only name parts that have a page. IDs refer to the original list. Row, stage, link and extra-card numbers start at 1. The tool chooses coordinates and draws the lines.

For example, the two screens in the Frontend example can share a lane. The two sheets in the Database example can sit in named columns. This example only groups items that already have proof.

```json
{
  "boards": {
    "frontend": {
      "lanes": [{"name":"Choose a colour","columns":[["start"],["edit"]]}],
      "side": [1]
    },
    "database": {
      "columns": [
        {"name":"Collection","sheets":["set"]},
        {"name":"Contents","sheets":["shade"]}
      ],
      "centres": ["set"]
    }
  }
}
```

**Frontend.** Put every connected screen in exactly one lane. Each lane has a short `name` and `columns`, read left to right. A column lists screen IDs in top-to-bottom order. The tool pairs a page address with its screen when their original titles match uniquely. If needed, use `addresses: [{"screen":"edit","page":2}]` for a proven match. Other address rows remain reachable in the band. Order all shared pieces with `side: [1,2]` and all isolated screens with `band: ["id"]`, or omit those fields for list order.

**Backend, API and Keys.** Each row or path is a lane. To name the buttons or change their order, list each row once, e.g. `lanes: [{"row":1,"name":"Mix a shade"}]`. Backend accepts a board-wide `stages` list and, per lane, an optional `stages` list of increasing stage numbers, one per step. The last stage holds the result. For example, `["Receive","Decide","Send"]` places a two-step path at `[1,2]`. Multiple results each get a run with the same original proof panels. Each API row has four stages and a refusal under a checked door. Each key row has three stages. In `side`, and in the API `band`, list row numbers in display order. Use `[]` to omit that region. To show a separate fact there, replace its row number with an object such as `{"row":1,"extra":1}`.

**Database.** List every connected sheet once under `columns`, using `{"name":"...","sheets":["id"]}`. Put the sheet IDs to highlight in `centres`. The original relationship words open the existing proof. To draw short end marks, provide a new card in `extra` and a `marks` entry such as `{"link":1,"fromMark":"many","toMark":"1","extra":1}`. A newly traced relationship uses `newLinks` with `from` and `to` sheet IDs in place of `link`. Read both ends, including whether a value can be absent or must be unique. Use `1`, `many` or `up to 1`. The marked endpoints become part of the statement the fresh reader checks. The original relationship stays accessible from its sheet. Order storage evidence in `side` by extra-card number and isolated sheets in `band` by ID. Select any sheet to open **Its columns**, then a column or the sheet’s own lines. Closing the source returns to the sheet’s column list.

**New evidence.** A board’s `extra` list holds up to 64 entries. Each has a `title`, a `description` and its own `proof`. Place each extra on the board that owns it. A side or band citation for a specific lane includes its path, door or key in the panel the fresh reader checks. A heading names a group. A factual claim needs a source panel. Keep layout choices outside the project, with the card list. New extra cards receive separate panel numbers so existing results keep working.

| Board | Lanes and boxes | Side and band |
|---|---|---|
| Frontend | Up to 12 lanes, 5 columns per lane, 6 screens per column and 24 per lane. | Up to 12 shared pieces and 32 isolated screens or unmatched address rows in the band. |
| Backend | Up to 12 paths, 1–8 steps and 1–4 results per path, 2–9 stages. A question has one stop. | Up to one side card per path. |
| API | Up to 30 doors, each with four map boxes and at most one stop. | Up to one side card and one band card per door. |
| Database | Up to 32 sheets of 25 columns each. Up to 5 named map columns with 12 sheets each and 8 centres. Up to 30 original relationships and 24 additional links. | Up to 12 storage cards and 32 unlinked sheets. |
| Keys | Up to 30 lanes, three map boxes per key. | Up to one side card per key. |

Keep Frontend lane and Database column headings within 44 characters. Backend, API and Keys button names take up to 32 and Backend stage headings up to 24. Dense graphs can reach the routing limit sooner. Follow the numbered reason to split a lane, move boxes or group fewer connections.

Earlier scrolling lists need no conversion. The same boxes and agreements are placed on boards using the recorded paths, row order and connected groups. When a list supplies no cardinality, the link keeps its original wording. Additional storage or check-location claims need supporting evidence. Single-part lists and overview-only lists keep their original shape.

### End to end

For a composed board, add `board` inside `pages.endToEnd`, beside `paths` and `links`. Name the boxes and their stages. The tool places the boxes and routes the arrows. It leaves out empty bands. Try one to four representative journeys. Use the same reference where paths meet.

A board card has a unique `id` beginning with `board.` followed by 1–64 lowercase letters, digits or dashes (start with a letter or digit). Give it a `title`, an optional list of up to four short `lines`, an optional `tag` and one `proof` covering all its words. A proof always contains `file`, `startLine` and `endLine`. Use a new card only when the part-page box does not already say what you need. A copied box keeps its original proof panel and agreement.

Name a borrowed part-page box by its position in the **input list**, counting from 1. For example, `frontend.2` means the second entry in `pages.frontend.screens`. If you reorder the part list, recheck your references.

- `api.1.caller` or `api.1.door` uses the caller or door in the first API row.
- `frontend.1` uses the first screen.
- `backend.1` uses the first node in the Backend list. For a question, `backend.1.no` uses its stop.
- `database.1` uses the first sheet. `keys.1` uses the key in the first Keys row.

The following `endToEnd` example borrows three consecutive Backend boxes. It adds a number from another file. Replace the example references and numbers with evidence from the project you are drawing.

```json
{
  "paths": [{ "name": "Mix a shade", "boxes": ["backend.1", "backend.2", "backend.3"] }],
  "board": {
    "cards": [{
      "id": "board.limit", "title": "Up to 12 shades",
      "proof": { "file": "palette.js", "startLine": 9, "endLine": 10 }
    }],
    "stages": [
      { "heading": "Choose", "boxes": ["backend.1"] },
      { "heading": "Check", "boxes": ["backend.2"] },
      { "heading": "Store", "boxes": ["backend.3"] }
    ],
    "saved": ["backend.3"],
    "numbers": ["board.limit"],
    "membership": [{ "ref": "board.limit", "paths": [1] }]
  }
}
```

Use these fields inside `board`. Lists contain references to part-page boxes or to entries in `cards`. Keep headings short. Headings name groups; put facts about the project in proof-bearing cards.

| Field | What to supply |
|---|---|
| `people`, `entries` | Up to six people, each with a name and one quiet line. For each person above a Screen band, give one entry such as `{"from":"board.artist","to":"board.picker","proof":{"file":"menu.js","startLine":2,"endLine":4}}`. The target is a Screen item or its caption. An existing directed part-page connection supplies its own evidence. |
| `screen` | Optional `caption` reference naming the screen technology and up to three `columns` such as `{"heading":"Inputs","items":["board.picker"]}`. Each column takes one to eight proved lines. |
| `starts` | Up to four arrows from a Screen item or its caption into the first Brain box of a path. Use `from`, `to` and a `proof` like a person entry. If a part page already proves that connection, its directed link is sufficient. Trace the screen action into the named handler before adding the arrow. |
| `brainCaption`, `stages` | Optional technology caption reference. Give 3–8 stages, each with a unique `heading` and 1–4 `boxes`. Place every non-stop journey box once. Each path advances to the right and may skip a stage. |
| `questions` | Part-page questions bring their stop automatically. For a new decision, supply `{"ref":"board.ready","stop":"board.empty","proof":{"file":"mix.js","startLine":7,"endLine":9}}`. Give the question and stop their own proved cards as well. The tool places the stop below the question. |
| `saved`, `written` | Identify the final boxes that hold saved results, up to four. For “What is written”, supply up to eight compact entries, each naming a sheet and what writes it. |
| `side` | Up to six services or stores. Give each a short title, a tag and three or four lines proved by its source. |
| `dataCaption`, `data` | Optional data caption reference and up to eight sheets, one card per sheet with its name and two lines. |
| `numbers` | Up to ten numbers. Include the unit and the decision each number controls. |
| `membership` | For cards around the paths, list the journeys that use each card, e.g. `{"ref":"board.artist","paths":[1,3]}`. Count paths from 1. A shared card may light for several buttons. The Brain takes its membership from the ordered paths. |

Give each visible reference a single place on the board. The same file can prove distinct cards when it shows both claims. Use `links` beside `board` for each consecutive pair in a journey that has no part-page connection. The proof must show the action that leads from the first box to the second. Leave a person, line, number or whole band out if its evidence is missing. If the tool refuses a crowded drawing, reduce the amount of text, the boxes, or the journeys named in the reason.

For a readable board, keep path names to 24 characters, stage headings to 16 and Screen column headings to 24. A side tag can use up to 12. For new Brain and People cards give one quiet line at most, and for data cards give at most two. Keep those titles and individual lines, and each line of a side card, within 64 characters. A compact Screen statement, caption or written row gets up to 80 characters in total, and a number gets up to 38. The tool can ask for fewer or shorter numbers when they would fill more than a laptop row. Full words and source lines stay in the panel when a tight box shortens its label.

#### Earlier End to end lists

Lists without `board` use the original layout. Each path has a button `name` and a list of `boxes` in request order. The last page draws a shared box or connection once, even when several paths use it.

Keep each title, description and proof on the original part page. Add a missing box there before naming it in a journey. The compact card opens the same panel. A question brings its red stop with it. To show a journey that ends at that stop, name the question and then its stop as the last box.

Use `links` for consecutive boxes whose connection the part pages do not already show. Give each link its direction and the file and lines showing that connection. A Frontend arrow, a Backend path connection, an API caller entering its door, or a Database link can be followed in the direction already drawn. You can omit `links` when all connections come from the part pages.

```json
{
  "paths": [
    {
      "name": "Read a colour",
      "boxes": ["api.1.caller", "frontend.1", "backend.1", "backend.2", "backend.3"]
    }
  ],
  "links": [
    {
      "from": "api.1.caller", "to": "frontend.1",
      "proof": { "file": "menu.js", "startLine": 2, "endLine": 4 }
    },
    {
      "from": "frontend.1", "to": "backend.1",
      "proof": { "file": "screens.js", "startLine": 3, "endLine": 4 }
    }
  ]
}
```

Give each journey a distinct name. “Everything” and “Where it stops” belong to the built-in controls. Use each box at most once in a journey. If the tool cannot place the boxes and route their arrows clearly on desktop and phone, it gives a numbered reason. Choose fewer boxes or fewer paths and draw again.

### Readable sizes

End to end lists without `board` accept 1–12 paths with 2–64 boxes per path. The drawing has room for up to 80 distinct cards, including automatic stops, 96 distinct arrows and 10 successive server columns. A crowded join can reach the space limit sooner.

The Frontend page can hold 1–64 screens, up to 96 arrows, 64 shared pieces and 96 page addresses. Each arrow must point to a different screen. List a given direction between two screens once.

The Backend page can hold 1–12 paths and 2–144 named boxes. Each path has a distinct starting box, 1–8 steps (including questions) and 1–4 ends. Every listed box must be used. Paths that meet must continue together to the same ends. A split after a shared step or a partial overlap between sets of ends receives a numbered reason.

The tool checks both layouts before drawing. If the selected layout needs more than four overlapping side lanes for screen arrows or server paths on a phone, it asks for a smaller set. Explain which connections were left out and why.

The other pages accept up to 30 doors, 30 keys, 32 sheets, 25 columns per sheet and 30 relationships. A link back to the same sheet or a sheet graph that needs more than three overlapping side lanes receives a numbered reason.

## Open a part deeper

After the owner names a part, add `deeper` inside `pages`. Use the key of an existing part page: `frontend`, `backend`, `api`, `database` or `keys`. Give each requested part one list of file groups. Its deeper page appears immediately after its regular page.

```json
{
  "deeper": {
    "frontend": [
      {
        "file": "screens.js",
        "functions": [
          { "name": "openPalette", "description": "Opens the list of saved colours.", "startLine": 8, "endLine": 26 }
        ]
      }
    ]
  }
}
```

Keep the files in reading order. Within each file, give the functions in source order. Use the name from the code and the full inclusive range of each function. The tool checks the whole range and copies up to the first 12 lines into the panel. A longer function’s panel also gives its full line count. New drawings save only fingerprints of the remaining lines, so a change there can require a redraw without showing the old words. Have the fresh reader read the full function before recording agreement.

A deeper page holds 1–12 files and up to 24 functions in total, with at least one function in each file. If it would exceed either limit, name fewer files or focus on fewer functions that do the part's work. The overview, faded parts and End to end cannot be opened deeper.

## Source evidence for all formats

Use exactly the fields shown. All names and descriptions must contain text. For `file`, give the path to a regular UTF-8 text file inside the selected project, using forward slashes between names. Start at the project root and omit `.` and `..` components. Never put source lines or secret values in the list.

Count lines from 1 and include both ends. For a single line, use the same integer twice. The tool checks the whole list, numbers the problems it finds, and draws only when all cards pass.

Each source-backed card and its panel show the exact file path. If the path contains a value the tool would hide, or has a familiar key shape, the tool refuses the card on every page so the path cannot disclose it. Cite another file that shows the same thing.

The tool recognizes values assigned to names such as `password` and `apiKey`, along with familiar key and signed-token shapes. It uses `[hidden]` for each match and tells readers when it has hidden letters in a panel’s source lines. At 16 characters or more, a known secret is hidden even inside longer text or when repeated back to back. For shorter secrets, a letter, digit, combining mark or underscore immediately beside the value keeps it part of the surrounding word or number.

When a card shows a root `.env` or `.env.*` file, it hides values on their own setting lines. Under an ordinary setting name, the tool looks for a nonnumeric value of at least 16 characters containing both letters and digits and no whitespace. Settings such as `PORT=3000`, `DEBUG=true` and `APP_NAME=Road` leave those numbers and words readable elsewhere.

For a scrolling list, naming a setting on the Keys page also lets the tool recognize its literal values, including quoted defaults and joined strings in common JavaScript, TypeScript and Python assignments. Prefer short source ranges that show how the code reads or uses the setting by name.

Unlisted values under ordinary names and values assembled in unfamiliar ways can escape recognition. Ask the owner to open the panels before sharing each new set of source lines, including the saved lines behind End to end arrows when that link appears. If a range would disclose a value, choose source lines that show the key by name and draw to a fresh file.

## The fresh reader's result

Draw the list once without a result. Every panel has a number (for example, `id="panel-2"`) and a `data-fingerprint` value in the HTML. Keep that drawing while a fresh agent opens the files and checks the cards. Take the number and fingerprint from the **panel that reader agreed with**. A faded overview card has no panel. A compact copy on End to end links to its original panel. Each new board card has its own numbered panel and fingerprint. Check its title, lines and tag in the context of its place on the board.

Save a separate UTF-8 JSON file beside the list. In this example, replace the placeholder with the panel's full 64-character fingerprint.

```json
{
  "agreed": [
    { "card": 2, "fingerprint": "<fingerprint from the agreed panel>" }
  ]
}
```

Leave out cards still awaiting a check. For a disagreement, correct the card, draw again and submit the new words and lines for a fresh reading. Copy the new fingerprint only after agreement.

The fingerprint covers the panel number, words, file, range and source lines, and for a box on a part page also its place on the board: its role, such as a check or an open door, and what it belongs to, such as the door a check guards, the sheet a column sits in, the key a use reads, the question a stop answers or the screens an arrow joins. What it belongs to is known by its name tag, title, words, file and the text of its lines, with the saved position and a folder-tied fingerprint of the source file included when the same declaration occurs more than once. Editing or copying that file into another project folder can require a fresh reading of its child. A unique owner can move with its children's agreements intact. If an owner's cited lines contain a hidden value, each card that depends on that owner needs a fresh reading when you draw the diagram again in the copied or moved folder, even if the card's own lines are public. If a panel moves to a different number, its box changes role or owner, or any of that evidence changes, have it checked again. For masked words or lines in a new drawing, the fingerprint also depends on the local project folder and the drawing key kept on the owner’s computer. Moving the project or losing the key can require a fresh reading of those cards. Comparing two diagrams can reveal that they came from the same project folder. Matching fingerprints made in the same folder with the same key can still reveal that two panels contain the same complete hidden line, even in different files. The fingerprints do not print the hidden letters. The tool gives numbered reasons for a result it cannot apply and leaves the output alone.

Page numbers follow the reading order. Panel numbers stay with the original cards when you add deeper pages. Each part's function cards have a separate sequence, so numbers can have gaps. When adding a deeper page, keep the latest agreement for each box, including entries used with `--apply`. Update each citation in the list to the range the reader agreed with. A changed claim, board role, owner or cited range needs another reading. Some older drawings lack enough evidence to carry a second reading into a redraw. If the tool refuses an agreement, have the reader check that card on the new drawing. When removing one, drop just its entries from the result. A change anywhere in a function's cited range calls for a new check, including lines beyond the opening excerpt.

From the installed skill folder containing `SKILL.md`, run this command with the actual paths.

```sh
node src/draw.mjs PROJECT_FOLDER LIST.json FINAL.html RESULT.json
```

The tool confirms that the files and lines exist. CHECKED records what the drawing agent reports about a fresh agent's reading. The tool cannot prove that reading took place. With no result file or an empty `agreed` list, every proof-carrying card shows FILE FOUND ONLY.

## Checking changed boxes again

For an ordinary box with hidden lines, the saved range fingerprint can identify a change in the original folder even when the masked text looks identical. In new drawings this also needs the original key. A changed ordinary box can still go to the fresh reader. When a copied or moved folder or an unavailable key prevents comparison, pass on the tool’s report of the hidden evidence it could not compare. Their marks record the earlier reading. Older boxes without that fingerprint can miss a replacement of the same shape.

After the owner says yes, use the four marked files. Choose the Dark Clean one. The card list is unnecessary.

```
node src/draw.mjs --changed PROJECT_FOLDER MARKED.html
```

Give the fresh reader its instructions and only the boxes printed by this command. Each entry gives the box's number, page, its place on the board when the drawing records one, title, description, file, current line range, masked lines and fingerprint. An owner location in the place description refers to current evidence when the tool can establish it. If it cannot, the entry identifies the saved location as unverified. An accepted reading counts copies of the raw cited lines just as the original drawing did. The first line in `lines` is `startLine`. Where the tool gives a possible new location, check whether those lines support the words on the box. The reader reads the supplied current lines for each box and answers “agree” or “not agree”. Use the fingerprint from the entry the reader actually read. The older fingerprint in the HTML identifies the earlier reading.

Put only the agreements into a result file, in the same small format as above. For example, if only box 2 received an agreement, use its number and its 64-character fingerprint in place of the example below.

```json
{"agreed":[{"card":2,"fingerprint":"replace this with the fingerprint the reader received"}]}
```

```
node src/draw.mjs --apply PROJECT_FOLDER MARKED.html RESULT.json NEW_DIAGRAM.html
```

Choose a new output name outside the project. The tool uses four looks from the same drawing and writes all four together. Omit a box for “not agree” or no answer. Those boxes stay CHANGED. With no agreements use `{"agreed":[]}`. An ordinary box whose file got shorter can be checked against the current lines supplied. If the file is empty, it has no lines to send to a reader. A box whose file moved or went missing needs to be drawn again. So does a function on a deeper page that changed in any way, hidden letters included, or whose lines down to the next drawn function changed: the tool never checks a function again from its old lines, leaves it out of `--changed` and refuses an agreement for it. Draw that part's deeper page again with the function's current full range. A diagram from before 0.5.0 cannot check a function for growth; the marked files name each such function.

When a saved End to end arrow’s cited lines change, the tool names both ends and asks for a redraw, even if an ordinary box cites the same lines. That box can go to the reader. An older drawing that omitted the arrow’s comparison reports the number of unverified arrows and still checks its boxes. If the evidence changed during the reading, mark again and have the fresh reader check the current evidence before recording an agreement.
