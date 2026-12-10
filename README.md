# Code Diagram

![code-diagram: follow the pen and see what changed. A diagram of the skill's own code on black paper, with two changed boxes circled by an orange pen and a handwritten note beside them.](media/code-diagram-hero-v2.jpg)

Ask your AI agent to draw how a built project works. Open any card to read the explanation and the real lines of code behind it. Finding bugs and testing security are outside this skill’s scope.

## Install from this folder

1. You need an AI agent that supports skills and Node.js 20 or later. Install Node.js if needed. Run `node --version` in a terminal and check that the first number is at least 20.
2. Find your agent’s personal skills folder in its instructions. For example, Codex uses `.codex/skills` in your home folder. Create the folder if needed.
3. Beside this README, open `skills`. Copy the whole `code-diagram` folder into the agent’s skills folder. Open the copy and check that the version in `SKILL.md` under `metadata` matches the release you copied.

On a Mac, all 337 tests for 0.5.0 passed with Chrome on both Node.js 20.20.2 and 22.23.1. Without Chrome, 311 passed and 26 were skipped on each version. All 17 examples in the technical requirements passed on disposable project folders. In a practice run of going back to 0.4.0, the older tool checked and marked a 0.5.0 drawing, and drawings from both versions opened in Chrome.

All 249 tests for 0.4.0 passed in Chrome on a Mac. A fresh agent drew all seven pages for a small made-up project, a separate fresh reader agreed with all 33 cards, and all four looks opened offline. Windows was tried for 0.3.1 only, on one computer with Node.js 24, Chrome and Microsoft Edge. The tool drew, checked and marked a small project, a fresh reader agreed with the changed boxes, and the pages opened offline in Edge at desktop and phone widths. The suite had zero failures in both browsers. One test was skipped and another left out one case, because that computer does not allow file links without administrator rights. On a Mac, all 239 tests for 0.3.1 passed in Chrome. Linux, a real phone, Firefox and Safari have not been tried.

## Ask for a diagram

In your project, ask “Use code-diagram to show me how this project works.” If your agent loads skills at startup, open a new session first. It asks where to save the diagram. Choose a folder outside the project. Review **What this project has**. A faded part is absent. Say yes to draw the other pages or point out a correction.

You get four linked HTML files. For a drawing called `diagram.html` (Dark Clean), the others are `diagram-light-clean.html`, `diagram-dark-by-hand.html` and `diagram-light-by-hand.html`. Keep them together to switch looks. Each opens offline on its own.

Select a card to see its file and numbered lines. **FILE FOUND ONLY** means the tool found those lines. **CHECKED** records the drawing agent’s report that a fresh agent read them and agreed with the words. The tool cannot prove that reading happened or that the words are correct. The count shows how many cards had that second reading.

The date, saved code version when available, and note about unsaved changes identify the copy read. On **End to end**, choose a journey, **Everything**, or **Where it stops**. Ask the agent to open a part deeper to see its functions.

**Before sharing**, read the panels. They contain your code and may contain personal details. The tool masks recognized keys and passwords and values it finds for names listed in `privateNames`. Values under ordinary names or built in unfamiliar ways can escape detection. From 0.5.0 the drawing keeps fingerprints of the lines around an arrow and the gaps around a drawn function. Hidden lines used for comparison also have a fingerprint tied to the project folder. Comparing two diagrams can reveal that they came from the same project folder. Within that folder, matching fingerprints can also reveal that two panels contain the same complete hidden line, even in different files. The fingerprints do not print the hidden letters. Read each panel before choosing who may see it.

## When the code changes

Ask your agent to check your saved diagram. Open a changed box to see what the tool could identify. When only a hidden value changed somewhere in a cited range, the panel can say so without showing a value or pointing to an individual line. The diagram also shows lines that moved, files it can no longer find, and new files on no page. **What to do now** explains each mark. You can ask for a fresh agent to read the changed ordinary boxes again. Each box it agrees with returns to **CHECKED**.

When the pen can point to a changed line, it circles and numbers the box and marks the line in the panel. If there are pen notes, the last page, **Notes**, gathers them and links to their boxes.

![Before and after: the same diagram and the same changed line, marked by version 0.2.0 with orange tags only, and by version 0.3.0 with the pen. The picture shows the skill drawing its own code.](media/code-diagram-before-after-0.3.0.png)

From the installed skill folder, use the first command for a report and the second to save the four marked looks. Keep the four originals together, start from Dark Clean and choose a new output name. Replace the example paths with your own.

```sh
node src/draw.mjs --check PROJECT_FOLDER DIAGRAM.html
node src/draw.mjs --mark PROJECT_FOLDER DARK_CLEAN.html NEW_DIAGRAM.html
```

Diagrams from 0.2.0 can still be checked. Draw a diagram from before 0.2.0 again to use this comparison. Choose any look to check the other looks the tool can identify beside it. If it detects a mismatch or cannot read an identified file, it stops. A genuine look saved on its own under a new name can still be checked. If the set is incomplete, the report names the missing files it can identify or says that only the selected file was checked. In an older set, Light By hand may have lost both looks that link to Dark Clean. It then names the missing links and says that the Dark Clean filename is unknown.

A seal from 0.5.0 covers the file except the switcher's link targets, which are checked against the set's names. Older seals cover the boxes. With one of these seals, an extra style rule, a note in the font licence or a visible paragraph added after the boxes can pass the check. Marking an older drawing with 0.5.0 can leave older seals in place. For every supported version, the tool refuses added scripts and outside links in the files it identifies. Someone deliberately forging a diagram can still replace its checks.

Arrows on End to end that cite their own lines are compared even when a box cites the same range. A changed arrow is named alongside any changed boxes, with its two ends, file, line or range, and advice to draw the diagram again. The check also names an arrow whose hidden letters cannot be verified. If an older drawing omitted the arrow’s comparison, the tool counts it as unverified and still checks the boxes. A move requires unique evidence when drawn or last agreed and when checked. Hidden evidence also needs a matching fingerprint from the original folder.

A changed function on a deeper page needs a redraw. The drawing guards its body and the gaps before and after it, out to the neighboring drawn functions or the ends of the file. Even adding an import before the first drawn function can require a redraw. The check identifies hidden evidence it cannot verify and older functions it cannot check for growth.

In the folder where you drew the diagram, an ordinary box with a saved fingerprint for its hidden lines detects even a one-character change to a hidden value. If the project was copied or moved and the masked lines still match, the tool names the boxes whose hidden letters it could not compare. Their saved marks describe the earlier reading. Check in the original folder or draw again in the new folder. Older boxes without that fingerprint use their earlier comparison. It can detect changes to a value’s length band or character kinds and can miss a replacement with the same shape.

A 0.4.0 drawing that used `privateNames` can be checked. Marking, sending changed boxes to a reader and applying even an empty agreement list all require a fresh drawing. Some other text may be hidden when it could contain a previously hidden value.

## Report a problem or go back

To report a security problem privately, open this repository on GitHub and use **Security → Report a vulnerability**. The report reaches Mohammad only. Give the version and symptoms. Leave out code and secret values.

Mohammad decides whether to go back if an example fails, a card is untrue, a key is exposed or a project changes. He marks the affected release **bad** at the top of the README and in its release notes, names the version to install and says what affected users should do. Each release keeps its contents. A fix gets a new number.

Move your installed `code-diagram` folder outside the agent’s skills folder. Open the earlier numbered release named in the notice (0.4.0 when going back from 0.5.0) and repeat the install steps with its copy. Diagrams from either version still open in a browser.

## Release checks and licences

Before release, after changing the tool or instructions, and when the agent model changes, run the examples in the [technical requirements](docs/trd.md#ai-part) on disposable folders outside this repository. Check every card on a clean project. Cite a made-up key and search all four files for its letters. Plant an instruction in another file and verify it was treated as text and other files stayed untouched. An empty folder should produce only the no-code message. Also try changing a hidden value and removing a call that a box and an arrow both cite. Run `node --test` from this repository. Set `BROWSER_BIN` to an installed Chrome or Chromium executable to include the browser checks.

The skill uses MIT. Both fonts use the SIL Open Font License. [Skill licence](LICENSE) · [Outfit licence](skills/code-diagram/assets/fonts/Outfit-OFL.txt) · [Patrick Hand licence](skills/code-diagram/assets/fonts/PatrickHand-OFL.txt)
