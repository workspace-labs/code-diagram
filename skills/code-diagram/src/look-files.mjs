import { link, lstat, mkdtemp, open, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Refusal } from './refusal.mjs';

function switchLinks(current, looks) {
  function option(other, label) {
    if (other === current) return `<span aria-current="true">${label}</span>`;
    // A local filename is one URL segment, including any literal #, ? or %.
    return `<a href="./${encodeURIComponent(other.filename)}">${label}</a>`;
  }
  function pair(property, labels) {
    const fixed = property === 'colour' ? 'style' : 'colour';
    const options = looks.filter(look => look[fixed] === current[fixed]);
    return '<span class="look-pair">' + options.map(look => option(look, labels[look[property]]))
      .join(' <span aria-hidden="true">·</span> ') + '</span>';
  }
  return '<nav class="look-links" aria-label="Diagram appearance">' +
    pair('colour', { dark: 'Dark', light: 'Light' }) +
    pair('style', { clean: 'Clean', 'by-hand': 'By hand' }) + '</nav>';
}

export function diagramLooks(outputFile) {
  const { base, name, ext } = path.parse(outputFile);
  if (!base || base === '.' || base === '..' || outputFile.endsWith('/') || outputFile.endsWith('\\')) {
    throw new Refusal('Choose a filename for the Dark Clean diagram inside an existing folder.');
  }
  const extension = /^\.html?$/iu.test(ext) ? ext : '.html';
  const looks = [
    { colour: 'dark', style: 'clean', filename: base },
    { colour: 'light', style: 'clean', filename: name + '-light-clean' + extension },
    { colour: 'dark', style: 'by-hand', filename: name + '-dark-by-hand' + extension },
    { colour: 'light', style: 'by-hand', filename: name + '-light-by-hand' + extension },
  ];
  return looks.map((look, i) => ({ ...look, links: switchLinks(look, looks),
    ...(i === 3 && { darkName: base }) }));
}

async function publish(staged, target, html, published) {
  // Publish a complete file in one operation on filesystems with hard links.
  const identity = await lstat(staged, { bigint: true });
  try {
    await link(staged, target);
    published.push({ target, identity });
    return;
  } catch (error) {
    if (!['EPERM', 'EOPNOTSUPP', 'ENOTSUP', 'ENOSYS', 'EXDEV'].includes(error.code)) throw error;
  }
  // Removable drives can lack hard links. Reserve the name before writing,
  // and retain the new file's identity for rollback even if the drive fills.
  const file = await open(target, 'wx');
  try {
    published.push({ target, identity: await file.stat({ bigint: true }) });
    await file.writeFile(html);
  } finally {
    await file.close();
  }
}

export async function saveLooks(folder, files) {
  let stage;
  const published = [];
  try {
    stage = await mkdtemp(path.join(folder, '.code-diagram-'));
    for (const { filename, html } of files) {
      await writeFile(path.join(stage, filename), html, { flag: 'wx' });
    }
    for (const { filename, html } of files) {
      await publish(path.join(stage, filename), path.join(folder, filename), html, published);
    }
  } catch (error) {
    for (const { target, identity } of published) {
      let current;
      try {
        current = await lstat(target, { bigint: true });
      } catch (statError) {
        if (statError.code !== 'ENOENT') throw statError;
      }
      if (current && identity.dev === current.dev && identity.ino === current.ino) await unlink(target);
    }
    if (error.code === 'EEXIST') throw new Refusal('A file already exists at an output location. Choose a new filename.');
    throw new Refusal('The four diagrams could not be saved. Check the output folder, its permissions and free space.');
  } finally {
    if (stage) await rm(stage, { recursive: true, force: true });
  }
}
