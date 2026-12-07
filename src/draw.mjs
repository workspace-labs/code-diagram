import { readFile, writeFile } from 'node:fs/promises';
import { readPart } from './read-part.mjs';
import { createRedactor } from './redact-part.mjs';
import { Refusal } from './refusal.mjs';
import { renderPage } from './render-page.mjs';

async function draw(args) {
  if (args.length !== 3) {
    throw new Refusal('Usage: node src/draw.mjs PROJECT_FOLDER LIST.json NEW_DIAGRAM.html');
  }
  const [projectFolder, listFile, outputFile] = args;
  let input;
  try {
    input = await readFile(listFile);
  } catch {
    throw new Refusal('1. The card list could not be read. Choose a readable JSON file.');
  }
  let list;
  try {
    list = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input));
  } catch {
    throw new Refusal('1. The card list must be a UTF-8 text file containing valid JSON.');
  }
  const redactor = await createRedactor(projectFolder, list);
  const part = await readPart(projectFolder, list, redactor);
  const html = await renderPage(redactor.redactPart(part));
  try {
    await writeFile(outputFile, html, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Refusal('A file already exists at the output location. Choose a new filename.');
    throw new Refusal('The diagram could not be saved. Check the output folder and its permissions.');
  }
}

try {
  await draw(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Refusal ? error.message : 'The drawing tool could not finish preparing the diagram.');
  process.exitCode = 1;
}
