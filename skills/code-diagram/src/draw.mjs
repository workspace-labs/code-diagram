import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { resultEntries } from './card-checks.mjs';
import { readDiagramStamp, stampSentence } from './diagram-stamp.mjs';
import { readProjectVersion } from './project-version.mjs';
import { readDiagram } from './read-diagram.mjs';
import { Refusal } from './refusal.mjs';
import { renderPage } from './render-page.mjs';
import { diagramLooks, saveLooks } from './look-files.mjs';

async function compare(projectFolder, diagramFile) {
  let html;
  try {
    if (!(await stat(diagramFile)).isFile()) throw new Error();
    html = await readFile(diagramFile, 'utf8');
  } catch {
    throw new Refusal('This diagram cannot be compared because the diagram file could not be read.');
  }
  const drawn = readDiagramStamp(html);
  if (!drawn) return 'This diagram cannot be compared because it has no readable code version record.';
  const now = await readProjectVersion(projectFolder);
  if (now.reason === 'git-missing') return 'This diagram cannot be compared because Git is unavailable on this computer.';
  if (!now.commit && now.reason === 'unavailable') return 'This diagram cannot be compared because the project’s code version could not be checked.';
  if (!now.commit) return 'This diagram cannot be compared because this project has no saved code versions.';
  if (!drawn.commit) return 'This diagram cannot be compared because no code version was recorded when it was drawn.';
  if (drawn.commit !== now.commit) return 'This diagram is older than the code because the project is at a different saved version.';
  if (now.dirty === null || drawn.dirty === null) return 'This diagram cannot be compared because the saved version matches but unsaved changes could not be checked.';
  if (drawn.dirty !== now.dirty) {
    return now.dirty
      ? 'This diagram is older than the code because the project now has changes that were not in the saved version.'
      : 'This diagram is older than the code because the changes it recorded are no longer present.';
  }
  return now.dirty
    ? 'This diagram cannot be confirmed because the project had unsaved changes when it was drawn and also has unsaved changes now.'
    : 'This diagram matches the code version and there are no changes not yet saved.';
}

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
  const files = await Promise.all(looks.map(async look => ({
    filename: look.filename, html: await renderPage(model, version, agreed, look),
  })));
  await saveLooks(path.dirname(outputFile), files);
  return [stampSentence(version), ...files.map(file => file.filename)].join('\n');
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 3 && (args[0] === '--check' || args.length !== 4)) {
    throw new Refusal('Use node src/draw.mjs PROJECT_FOLDER LIST.json NEW_DIAGRAM.html [RESULT.json] to draw or node src/draw.mjs --check PROJECT_FOLDER DIAGRAM.html to compare.');
  }
  console.log(args[0] === '--check' ? await compare(args[1], args[2]) : await draw(...args));
} catch (error) {
  console.error(error instanceof Refusal ? error.message : 'The drawing tool could not finish preparing the diagram.');
  process.exitCode = 1;
}
