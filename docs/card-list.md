# Write a card list

Save a UTF-8 JSON object with a `project` name and one `part`. Give the part a `name` and a nonempty `cards` array, ordered the way the reader should follow the drawing.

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

Replace the placeholders with the names and locations in the project being drawn. Use exactly the fields shown. All names and descriptions must contain text. For `file`, give the path to a regular UTF-8 text file inside the selected project, using forward slashes between names. Start at the project root and omit `.` and `..` components.

Count lines from 1 and include both ends. For a single line, use the same integer twice. The tool checks the whole list, numbers the problems it finds, and draws only when all cards pass.

Each card and panel shows the exact file path. If the path itself contains a recognized long secret or has a familiar key shape, the tool refuses the card so the path cannot disclose it.

The tool recognizes values assigned to names such as `password` and `apiKey`, along with familiar key and signed-token shapes. It uses `[hidden]` for each match and tells readers when it has hidden letters in a panel’s source lines. At 16 characters or more, a known secret is hidden even inside longer text or when repeated back to back. For shorter secrets, a letter, digit, combining mark or underscore immediately beside the value keeps it part of the surrounding word or number.

When a card shows a root `.env` or `.env.*` file, it hides values on their own setting lines. Under an ordinary setting name, the tool looks for a nonnumeric value of at least 16 characters containing both letters and digits and no whitespace. Settings such as `PORT=3000`, `DEBUG=true` and `APP_NAME=Road` leave those numbers and words readable elsewhere.

A secret stored only under an ordinary name with no recognizable key shape stays visible, so check the panels before sharing the diagram.
