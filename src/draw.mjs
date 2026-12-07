import { readFile, writeFile } from 'node:fs/promises';
import { readPart } from './read-part.mjs';
import { renderPage } from './render-page.mjs';

async function draw(args) {
  if (args.length !== 3) {
    throw new Error('Usage: node src/draw.mjs PROJECT_FOLDER LIST.json NEW_DIAGRAM.html');
  }
  const [projectFolder, listFile, outputFile] = args;
  const input = await readFile(listFile, 'utf8');
  let list;
  try {
    list = JSON.parse(input);
  } catch {
    throw new Error('The card list must be valid JSON.');
  }
  const part = await readPart(projectFolder, list);
  const html = await renderPage(part);
  await writeFile(outputFile, html, { flag: 'wx' });
}

try {
  await draw(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
