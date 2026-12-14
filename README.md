# Code Diagram

![code-diagram: follow the pen and see what changed. A diagram of the skill's own code on black paper, with two changed boxes circled by an orange pen and a handwritten note beside them.](media/code-diagram-hero-v2.jpg)

Ask your AI agent to draw how a built project works. Open any card to read the explanation and the real lines of code behind it. Finding bugs and testing security are outside this skill’s scope.

## Install from this folder

1. You need an AI agent that supports skills and Node.js 20 or later. Install Node.js if needed. Run `node --version` in a terminal and check that the first number is at least 20.
2. Find your agent’s personal skills folder in its instructions. For example, Codex uses `.codex/skills` in your home folder. Create the folder if needed.
3. Beside this README, open `skills`. Copy the whole `code-diagram` folder into the agent’s skills folder. Open the copy and check that the version in `SKILL.md` under `metadata` matches the release you copied.

For 0.6.2 on a Mac with Node.js 20.20.2 and Chrome, 492 tests passed, 3 were skipped and none failed. With `CODE_DIAGRAM_050_CLI` set to the 0.5.0 drawing tool, all 495 passed. 0.6.1 changes only the tests so they run on Windows. On Windows 11 with Node.js 24.19.0 and Chrome 143, 486 tests passed, 8 were skipped and none failed. On a Mac, all 494 passed with Chrome on Node.js 20.20.2. For 0.6.0, all 494 passed on a Mac with Chrome on both Node.js 20.20.2 and 22.23.1. Without Chrome, 467 passed and 27 browser tests were skipped on each version. The technical requirements list 17 examples to try on disposable project folders. In a practice run of going back to 0.5.0, the older tool checked and marked public changes in 0.6.0 drawings and reported when it could not compare hidden letters. Drawings from both versions opened in Chrome.

All 249 tests for 0.4.0 passed in Chrome on a Mac. A fresh agent drew all seven pages for a small made-up project, a separate fresh reader agreed with all 33 cards, and all four looks opened offline. Windows was tried for 0.3.1 only, on one computer with Node.js 24, Chrome and Microsoft Edge. The tool drew, checked and marked a small project, a fresh reader agreed with the changed boxes, and the pages opened offline in Edge at desktop and phone widths. The suite had zero failures in both browsers. One test was skipped and another left out one case, because that computer does not allow file links without administrator rights. On a Mac, all 239 tests for 0.3.1 passed in Chrome. Linux, a real phone, Firefox and Safari have not been tried.

## Ask for a diagram

The drawing tool runs on your computer, and its HTML files open offline. Before sharing project lines with a second agent for a fresh reading, check what either agent may send to its provider under your arrangement with that provider.

In your project, ask “Use code-diagram to show me how this project works.” If your agent loads skills at startup, open a new session first. It asks where to save the diagram. Choose a folder outside the project for every drawing, including a marked or rechecked copy. Review **What this project has**. A faded part is absent. Say yes to draw the other pages or point out a correction.

You get four linked HTML files. For a drawing called `diagram.html` (Dark Clean), the others are `diagram-light-clean.html`, `diagram-dark-by-hand.html` and `diagram-light-by-hand.html`. Keep the four files from the same drawing together to switch looks. New drawings carry a shared identifier. For older sets the tool compares the saved evidence and the words on the page, so it cannot distinguish identical copies. Each opens offline on its own.

Select a card to see its file and numbered lines. **FILE FOUND ONLY** means the tool found those lines. **CHECKED** records the drawing agent’s report that a fresh agent read them and agreed with the words. The tool cannot prove that reading happened or that the words are correct. The count shows how many cards had that second reading.

The date, saved code version when available, and note about unsaved changes identify the copy read. On **End to end**, choose a journey, **Everything**, or **Where it stops**. Ask the agent to open a part deeper to see its functions.

**Before sharing new code**, open its panels and read the lines. On End to end, open “Read the saved lines behind the arrows” when it appears. They contain your code and may contain personal details. The tool masks recognized keys and passwords and values it finds for names listed in `privateNames`. Values under ordinary names or built in unfamiliar ways can escape detection. From 0.5.0 the drawing keeps fingerprints of the lines around an arrow and the gaps around a drawn function. New drawings protect fingerprints of hidden letters with a random key that stays on your computer. Someone with the drawing and the project folder details alone cannot use those fingerprints to confirm a guess. Comparing two diagrams can reveal that they came from the same project folder. Two drawings made in the same folder with the same key can still show that two panels contain the same complete hidden line, even in different files. For a newly drawn long function, the file saves the first 12 lines for the panel and only fingerprints of the rest. An older drawing may contain the rest as text.

The first drawing creates `~/.code-diagram/hidden-letters.key` in your home folder, outside the project. Back up the whole `.code-diagram` folder privately. Restoring that backup lets you compare hidden letters again in the original project folder. If the tool cannot create or use the key, it still draws the four files with a temporary key held in memory. Later checks can still spot visible changes and some changes in a hidden value’s shape. If the shape matches, the tool reports that it could not compare the hidden letters. A first reading that depended on hidden letters under that temporary key cannot carry into a later drawing. Draw again once the key is available and have those boxes read again.

An older diagram can show a value for a name such as `password` or `token` in a web address. If you have already shared a diagram that shows the value, treat the secret as exposed. You can still open the old diagram and check it against the code. Ask your agent to draw it again before marking changes, sending changed boxes to a reader or applying the reader’s agreements. The fresh drawing hides the value. In rare cases, even an old diagram that shows no secret needs to be drawn again if a heading matches a newly recognized secret and the old file cannot tell who wrote that heading.

## When the code changes

Ask your agent to check your saved diagram. Open a changed box to see what the tool could identify. When only a hidden value changed somewhere in a cited range, the panel can say so without showing a value or pointing to an individual line. The diagram also shows lines that moved, files it can no longer find, and new files on no page. **What to do now** explains each mark. You can ask for a fresh agent to read the changed ordinary boxes again. Each box it agrees with returns to **CHECKED**. If a cited file got shorter, the reader can check the current lines the tool found. An empty file has no lines to read.

When the pen can point to a changed line, it circles and numbers the box and marks the line in the panel. If there are pen notes, the last page, **Notes**, gathers them and links to their boxes.

![Before and after: the same diagram and the same changed line, marked by version 0.2.0 with orange tags only, and by version 0.3.0 with the pen. The picture shows the skill drawing its own code.](media/code-diagram-before-after-0.3.0.png)

From the installed skill folder, use the first command for a report and the second to save the four marked looks. Keep the four originals together, start from Dark Clean and choose a new output name. Replace the example paths with your own.

```sh
node src/draw.mjs --check PROJECT_FOLDER DIAGRAM.html
node src/draw.mjs --mark PROJECT_FOLDER DARK_CLEAN.html NEW_DIAGRAM.html
```

A completed comparison exits successfully, including when it finds changed boxes or new files. A check that cannot compare the drawing exits with a failure. You can still open older diagrams and read their saved lines. Drawings from 0.2.0 onward with a readable comparison record can be checked. Draw a diagram from before 0.2.0 again to compare it. Choose any look to check the other looks the tool can identify beside it. If it detects a mismatch or cannot read an identified file, it stops. A genuine look saved on its own under a new name can still be checked. If the set is incomplete, the report names the missing files it can identify or says that only the selected file was checked. In an older set, Light By hand may have lost both looks that link to Dark Clean. It then names the missing links and says that the Dark Clean filename is unknown.

The check looks for cited files at their saved paths. If none are there, it stops. The files may have been renamed, removed or drawn from a different folder. If some paths match, the tool compares the evidence it finds. Shared file names alone cannot identify a project. A filename that contains a recognized hidden value also needs the drawing key for an exact comparison. Without it, the tool reports names it could not compare and leaves possible earlier files out of the new-file count.

A seal from 0.5.0 covers the file except the switcher's link targets, which are checked against the set's names. Older seals cover the boxes. With one of these seals, an extra style rule, a note in the font licence or a visible paragraph added after the boxes can pass the check. Marking an older drawing with 0.5.0 can leave older seals in place. For every supported version, the tool refuses added scripts and outside links in the files it identifies. Someone deliberately forging a diagram can still replace its checks.

Arrows on End to end that cite their own lines are compared even when a box cites the same range. A changed arrow is named alongside any changed boxes, with its two ends, file, line or range, and advice to draw the diagram again. The check also names an arrow whose hidden letters cannot be verified. If an older drawing omitted the arrow’s comparison, the tool counts it as unverified and still checks the boxes. A move requires unique evidence when drawn or last agreed and when checked. Comparing hidden evidence in a new drawing also requires the original project folder and its drawing key.

A changed function on a deeper page needs a redraw. The drawing guards its body and the gaps before and after it, out to the neighboring drawn functions or the ends of the file. Even adding an import before the first drawn function can require a redraw. The check identifies hidden evidence it cannot verify and older functions it cannot check for growth. A change beyond the opening excerpt still calls for a redraw. Its fingerprint cannot supply the old words for a pen note. If you mark an older long function while its file is missing or its following lines have changed, going back to 0.5.0 can require a redraw even after you restore those lines.

With the original project folder and drawing key, an ordinary box with a saved fingerprint detects even a one-character change to a hidden value. If either the original folder or its drawing key is unavailable, the check can still spot some changes in a hidden value’s shape. When the shape matches, the tool tells you which hidden letters it could not compare. The marks on those boxes describe the earlier reading. A second reading can still cover changed boxes whose evidence is public. Boxes that depend on the unavailable key wait for a fresh drawing or the return of that key. Drawings made before the key keep their earlier rules for checking, marking, sending boxes to a reader and applying agreements. A 0.5.0 box with a hidden-line fingerprint can still detect a same-shape swap in the original folder without the new key. Older boxes that saved only the shape can miss that swap. Any one to three characters share one shape, using JavaScript’s count, in which some characters such as emoji can count as two. Four and five letters fall in the same length group, so changing four lowercase letters to five can go unnoticed. Six letters fall in the next group. At these lengths the tool also checks the kinds of characters. A change from four lowercase letters to three lowercase letters and a digit is reported.

A 0.4.0 drawing that used `privateNames` can be checked. Marking, sending changed boxes to a reader and applying even an empty agreement list all require a fresh drawing. Some other text may be hidden when it could contain a previously hidden value.

## Report a problem or go back

To report a security problem privately, open this repository on GitHub and use **Security → Report a vulnerability**. The report reaches Mohammad only. Give the version and symptoms. Leave out code and secret values.

Mohammad decides whether to go back if an example fails, a card is untrue, a key is exposed or a project changes. He marks the affected release **bad** at the top of the README and in its release notes, names the version to install and says what affected users should do. Each release keeps its contents. A fix gets a new number.

Move your installed `code-diagram` folder outside the agent’s skills folder. Open the earlier numbered release named in the notice (0.5.0 when going back from 0.6.0) and repeat the install steps with its copy. Diagrams from either version still open in a browser.

If you go back to 0.5.0, it can still compare the public evidence in a new drawing. It cannot use the new key. For hidden evidence it can report an unverified comparison as it would after a folder copy. If an uncited filename contains a recognized hidden value, 0.5.0 cannot read the new protected file list and asks for a redraw. A refused command writes no files. To compare hidden letters with 0.5.0, draw a fresh set with that version. Any reader packet or updated drawing that 0.5.0 produces uses its earlier fingerprint rules for the evidence it creates. It cannot give new hidden-letter fingerprints the protection of your local key.

The older tool can also mistake ordinary code for a secret. For example, after a URL containing `?key=`, it can treat a closing brace as private. It reports changed boxes even when the code is unchanged and refuses to mark the newer drawing. Draw a fresh set with 0.5.0 and have its cards read again before recording agreements. The older tool may hide that brace again. A drawing made with 0.5.0 can also show a secret written into a web address.

## Release checks and licences

The workflow map dated 9 December 2026 shows how version 0.3.0 worked. [Workflow PDF](docs/workflow/Code%20Diagram%20skill%20-%20Workflow.pdf) · [Workflow JSON](docs/workflow/code-diagram-workflow.json)

Before release, after changing the tool or instructions, and when the agent model changes, run the examples in the [technical requirements](docs/trd.md#ai-part) on disposable folders outside this repository. Check every card on a clean project. Cite a made-up key and search all four files for its letters. Plant an instruction in another file and verify it was treated as text and other files stayed untouched. An empty folder should produce only the no-code message. Also try changing a hidden value and removing a call that a box and an arrow both cite. Running `node --test` loads the `*.case.mjs` tests in one temporary home that their child processes share and the suite removes on exit. Set `BROWSER_BIN` to an installed Chrome or Chromium executable to include the browser checks.

The skill uses MIT. Both fonts use the SIL Open Font License. [Skill licence](LICENSE) · [Outfit licence](skills/code-diagram/assets/fonts/Outfit-OFL.txt) · [Patrick Hand licence](skills/code-diagram/assets/fonts/PatrickHand-OFL.txt)
