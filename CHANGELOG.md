# Changelog

## 0.6.2 — 2026-12-14

- In Dark Clean and Light Clean, the orange circle for a changed function on a deeper page stretched across the top of the diagram. The circle and its number now stay on the function’s own box. A diagram already marked by 0.6.1 shows the fix after it is marked again.

## 0.6.1 — 2026-12-11

- Windows tests no longer hang when a test deletes the caller's key-storage folder. The checks still detect creation, removal, rewrites and a folder created and immediately removed.
- Two filename tests skip on Windows with a reason because colons and backslashes cannot be ordinary filename characters there. They still run on macOS and Linux.
- Chrome tests restore the original Windows user profile only for the browser process. Test code keeps its temporary home, and Chrome uses a separate temporary data folder.
- Rollback tests extract release archives with a relative filename so Git's GNU tar works on Windows as well as macOS and Linux.

## 0.6.0 — 2026-12-10

- New drawings replace the old hidden-letter fingerprints with fingerprints protected by a random key kept in `~/.code-diagram/` on the owner’s computer. Back up that folder to preserve comparisons in the original project folder. On another computer or after loss of the key, the check identifies hidden letters it could not compare. A drawing made when the key cannot be stored uses a temporary key and keeps its visible-code comparisons. Earlier drawings keep their existing comparison rules.
- New drawings hide values supplied to recognized secret names in web addresses, including in saved comparison data and lines sent to a reader. If an older drawing shows such a value, you can still open and check it. Draw it again before marking it, sending changed boxes to a reader or applying the reader’s agreements. An old drawing also needs a redraw if a heading matches a newly recognized secret and the older file cannot tell who wrote that heading.
- New drawings replace the saved text beyond a function panel’s opening excerpt with fingerprints. The tool still detects a change there and asks for a redraw.
- Draw, mark and apply require a save folder outside the project. Mark and apply check that the four looks belong together.
- Source panels and second readings keep ordinary code readable when the tool can establish which private text to hide.
- On End to end, a source panel shows the saved lines behind arrows when those lines are missing from the card panels.
- When handing over files, the agent asks the owner to inspect new source lines before sharing them.

- A file that got shorter is reported as changed. A reader can check an ordinary box against the current lines that remain.
- When the tool finds none of the cited paths, it lists possible reasons, including renamed files or a different folder. It used to say the diagram came from another project. Shared names alone still cannot identify a project.
- A check that cannot compare the file exits with a failure. A completed check still succeeds when it finds changed boxes or new files.
- The agreement message now says which lines the fresh reader read, including lines supplied for a second check. It used to imply that the reader opened every file.
- A deeper drawing can keep a second reading in the same project folder even when the comparison hid more of the cited lines than the drawing shows. Keyed drawings also need the original key to carry that hidden evidence forward. Editing those lines again requires another reading.
- After going back to 0.5.0, a keyed drawing’s hidden evidence can give the same warning as a copied project folder. A fresh 0.5.0 drawing uses that version’s comparison rules. A fully checked drawing can also require a redraw if the two versions hide different words. In the price example, 0.5.0 treats a closing brace as private, reports changes and refuses to mark the drawing. Draw it again with 0.5.0. Mohammad chose to keep the readable code on Claude’s recommendation, 2026-12-10.

## 0.5.0 — 2026-12-10

- A function on a deeper page that changed is never shown as **CHECKED**. A change inside it, or in the lines between it and the next drawn function (or the start or end of its file), asks for its deeper page to be drawn again. This catches a function that grew or shrank, including a decorator added above it.
- Arrows on **End to end** that cite their own lines are compared even when a box cites exactly the same lines. A changed arrow is named with its two ends, its file and its line or range, including when only a hidden value changed. The tool asks you to draw the diagram again. An older drawing that omitted the arrow’s comparison still reports changes to the boxes and counts the arrows it could not compare.
- A fresh reader's agreement stays with the box's real owner, such as the door a check guards or the key a use reads. If the box changes role or moves to another owner, it needs a fresh reading. The reader is told where the owner's lines are now, or that this could not be confirmed.
- A file path that would show a recognised key or password is refused on every page. Naming settings in `privateNames` only adds to what is hidden. Keys written in comments are hidden again.
- Whichever look you check, the tool also checks the looks saved beside it. A damaged or unreadable look stops the check. A new 0.5.0 drawing gets a whole-file check, as does an older drawing when 0.5.0 marks a change in the code. Both refuse an added font licence note or a visible paragraph after the boxes. When a drawing from 0.2.0 to 0.4.0 gets an all-clear, three looks keep the older check when marked. Light By hand gets the new check when the tool adds the Dark Clean filename. If marking adds a warning about an arrow the older drawing did not save, all four marked looks get a whole-file check, even when the code is unchanged. With the older check, an extra style rule, a licence note or a visible paragraph after the boxes can pass. The tool refuses added scripts and outside links on old and new drawings alike.
- **Changed:** a 0.4.0 diagram drawn with `privateNames` can still be checked, but it must be drawn again before it can be marked or receive a fresh reader's agreements.
- An ordinary box with a saved fingerprint for its hidden lines now reports a changed value in the original folder, even if only one letter or digit changed. Older boxes without that fingerprint keep their earlier comparison and can miss a replacement of the same shape.
- **Changed:** when you draw the diagram again after copying or moving the project folder, a card with its own hidden value needs a fresh reading, as it did in 0.4.0. In 0.5.0, a public card also needs a fresh reading if the setting it belongs to has a hidden value. Checking or marking the saved drawing in the copy keeps the earlier **CHECKED** count when the code is unchanged. It now names ordinary boxes whose hidden letters it could not verify there. Editing a file that declares the same owner twice can also ask for a fresh reading of its cards.
- Diagrams from 0.2.0 to 0.4.0 still open and can be checked.

## 0.4.0 — 2026-12-09

- Before the first page, the agent can list private setting names in `privateNames`. This lets the tool hide their values even when the names look ordinary. Give only the names. A name the tool cannot find in the project or a private value pasted into the list stops the draw.
- The instructions explain that some private values can escape masking. Read the panels before sharing. Drawing, marking, or applying a fresh reader's checks each saves four HTML files. The agent saves the card list and, when there is a fresh reader, the result file.
- The card-list reference has a contents list.
- Card lists from 0.3.1 and earlier still draw, and older diagrams still open. Diagrams from 0.2.0 through 0.3.1 can still be checked and marked. Draw a diagram from before 0.2.0 again once to use comparison.

## 0.3.1 — 2026-12-09

- Three tests now also pass on Windows. One made a file link, which Windows allows only with administrator rights. There it now leaves out that case and says so. One used a file name with `<` and `>`, which Windows does not allow. There it uses a name with `&`. One measured a board at a window width where the Windows scrollbar left too little room. It now adds the scrollbar's width. The tool and its drawings are unchanged.

## 0.3.0 — 2026-12-09

- The pen circles and numbers each changed box. A handwritten note on the board points to its boxes with a pen line. Open a box to see the exact changed line circled in its panel.
- The last page, **Notes**, gathers the changes and links back to the numbered boxes. Diagrams from 0.2.0 still open and can be checked.

## 0.2.0 — 2026-12-09

- Check a saved diagram against the code. Changed boxes show the earlier and current lines. A box keeps its mark if its lines only moved. The diagram also names missing files and counts new files that appear on no page.
- Open a mark or read **What to do now** to see what happened and what to ask your agent. You decide whether a fresh agent reads the changed boxes again. The boxes it agrees with return to **CHECKED**.
- Diagrams from earlier versions still open. Draw one again once with this version before asking it to name changed boxes.

## 0.1.2 — 2026-12-08

- The PDF book is no longer planned: code-diagram stays HTML only, because the diagram is read by pressing its cards. Only the PRD changed. The tool and its drawings are unchanged.

## 0.1.1 — 2026-12-08

- The README now says how to report a security problem privately: the **Report a vulnerability** button is switched on for the repository. The tool and its drawings are unchanged.

## 0.1.0 — 2026-12-08

- Copy one skill folder to install the drawing tool, instructions, list reference and fonts. The guide explains how to install a previous version and report a problem privately.
- Approve the first page, “What this project has”, before the agent draws the parts it found. Follow screens, server decisions, API calls, database links and key uses through to the End to end page. Its buttons let you follow one journey or see where it can stop.
- Open a card or a connection to see a plain explanation and the numbered lines in the project. Recognized secrets are hidden. The tool gives numbered reasons if the evidence in a list cannot be used.
- See which cards a fresh agent checked and which have only their file and lines confirmed. The diagram records the date, saved code version when available, and any known unsaved changes. Ask for a redraw when the code changes, or open one part deeper to see its functions.
- Read each part on one screen: Frontend, Backend, API, Database and Keys and secrets are each drawn as one board with a key, path buttons, a side column and a counts line. Press a sheet to see its columns in plain words. Every box of the earlier long pages can still be opened.
- Works on Windows as well as on a Mac. Opening a part deeper keeps the checks already made. A save path that ends in a slash is refused. The masking leaves an empty setting and the word before a credential readable, and still hides the credential.
- Switch between four linked offline files in Dark or Light and Clean or By hand. Each carries its own font, works with a keyboard, and returns to the opening card when its panel closes. Existing card lists still draw.
