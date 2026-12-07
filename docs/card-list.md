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

Count lines from 1 and include both ends. For a single line, use the same integer twice. The tool reads the code from disk. A missing file or an out-of-range line stops the drawing before it writes the output.
