import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { resultEntries } from './card-checks.mjs';
import { stampSentence } from './diagram-stamp.mjs';
import { readProjectVersion } from './project-version.mjs';
import { readDiagram } from './read-diagram.mjs';
import { Refusal } from './refusal.mjs';
import { renderPage } from './render-page.mjs';
import { diagramLooks, saveLooks } from './look-files.mjs';

async function readJson(file, label) {
  let input;
  try {
    input = await readFile(file);
  } catch {
    throw new Refusal(`1. The ${label} could not be read. Choose a readable JSON file.`);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input));
  } catch {
    throw new Refusal(`1. The ${label} must be a UTF-8 text file containing valid JSON.`);
  }
}

async function draw(projectFolder, listFile, outputFile, resultFile) {
  const list = await readJson(listFile, 'card list');
  const agreed = resultFile === undefined ? [] : resultEntries(await readJson(resultFile, 'check result'));
  const version = await readProjectVersion(projectFolder);
  const model = await readDiagram(projectFolder, list);
  const after = await readProjectVersion(projectFolder);
  if (version.commit !== after.commit || version.dirty !== after.dirty || version.reason !== after.reason) {
    throw new Refusal('The code version changed while the files were being read. Run the drawing tool again.');
  }
  const looks = diagramLooks(outputFile);
  const drawingId = randomUUID();
  const files = await Promise.all(looks.map(async look => ({
    filename: look.filename, html: await renderPage(model, version, agreed, { ...look, drawingId }),
  })));
  await saveLooks(path.dirname(outputFile), files, projectFolder);
  const warning = model.keyAvailable ? [] : ['The local comparison key is unavailable. Hidden letters in this drawing cannot be compared later.'];
  return [stampSentence(version), ...warning, ...files.map(file => file.filename)].join('\n');
}

try {
  const args = process.argv.slice(2);
  if (args[0] === '--check' && args.length === 3) {
    console.log(await checkDiagram(args[1], args[2]));
  } else if (args[0] === '--mark' && args.length === 4) {
    console.log(await markDiagram(args[1], args[2], args[3]));
  } else if (args[0] === '--changed' && args.length === 3) {
    console.log(await changedReaderInput(args[1], args[2]));
  } else if (args[0] === '--apply' && args.length === 5) {
    const agreed = resultEntries(await readJson(args[3], 'check result'));
    console.log(await markDiagram(args[1], args[2], args[4], agreed));
  } else if (!['--check', '--mark', '--changed', '--apply'].includes(args[0]) && (args.length === 3 || args.length === 4)) {
    console.log(await draw(...args));
  } else {
    throw new Refusal('Use node src/draw.mjs PROJECT_FOLDER LIST.json NEW_DIAGRAM.html [RESULT.json] to draw, --check PROJECT_FOLDER DIAGRAM.html to compare, or --mark PROJECT_FOLDER DARK_CLEAN.html NEW_DIAGRAM.html to save the four looks. Use --changed PROJECT_FOLDER MARKED.html to prepare the changed boxes and --apply PROJECT_FOLDER MARKED.html RESULT.json NEW_DIAGRAM.html to record their fresh agreements.');
  }
} catch (error) {
  console.error(error instanceof Refusal ? error.message : 'The drawing tool could not finish preparing the diagram.');
  process.exitCode = 1;
}
