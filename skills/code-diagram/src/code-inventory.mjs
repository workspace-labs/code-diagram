import { createHash } from 'node:crypto';
import { readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { privateFingerprint } from './hidden-evidence.mjs';
import { readSource } from './project-source.mjs';
import { validPath } from './read-part.mjs';
import { Refusal } from './refusal.mjs';

// Count regular UTF-8 source, markup, stylesheet and build-script files. Skip
// hidden paths, symbolic links, dependency trees and generated output.
const extensions = new Set((
  'js jsx mjs cjs ts tsx mts cts vue svelte astro html htm css scss sass less ' +
  'py rb php java kt kts swift go rs c h cc cpp cxx hpp cs fs fsx vb scala ' +
  'dart lua r jl ex exs erl hrl hs clj cljs ml mli sh bash zsh fish ps1 sql ' +
  'graphql gql proto sol asm s pl pm groovy gradle cmake'
).split(' '));
const buildFiles = new Set(['Makefile', 'CMakeLists.txt', 'Dockerfile', 'Rakefile']);
const settingFiles = /(?:^\.env(?:\..+)?$|\.(?:json5?|ya?ml|ini|conf|cfg|properties|toml)$)/iu;
const skippedDirs = new Set(['node_modules', 'vendor', 'dist', 'build', 'out', 'target', 'coverage',
  'release', 'venv', '__pycache__', 'Pods', 'DerivedData', 'bin', 'obj']);
const nameLimit = 20;
export const noInventory = 'New files cannot be counted for this drawing.';

export async function codePaths(folder, observeSettings) {
  const root = await realpath(folder);
  const paths = [];
  async function visit(directory) {
    let entries;
    try {
      entries = await readdir(path.join(root, directory), { withFileTypes: true });
    } catch {
      throw new Refusal('The project folders could not all be read to count new files.');
    }
    for (const entry of entries) {
      const settingsFile = observeSettings && settingFiles.test(entry.name) && entry.isFile();
      if (entry.name.startsWith('.') && !settingsFile) continue;
      const relative = directory ? directory + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        if (!skippedDirs.has(entry.name)) await visit(relative);
      } else if (entry.isFile()) {
        const codeFile = buildFiles.has(entry.name) || extensions.has(path.extname(entry.name).slice(1).toLowerCase());
        if (!codeFile && !settingsFile) continue;
        const { lines } = await readSource(root, relative);
        if (!lines) continue;
        if (lines[0] === '<!doctype html>' && lines.some(line => line.includes('<header>') &&
            line.includes('<span>— how it works inside</span></h1>')) &&
            lines.some(line => line.includes('<template id="source-comparison">') || line.includes('id="diagram-stamp"'))) continue;
        observeSettings?.(lines.join('\n'), relative);
        if (codeFile) paths.push(relative);
      }
    }
  }
  await visit('');
  return paths.sort();
}

function fingerprint(relative) {
  return createHash('sha256').update(relative).digest('hex');
}

// The public edges can locate a possible old name even after its private value
// disappears from today's settings. Their lengths describe public text only.
function edgeHash(file, prefix, suffix) {
  return fingerprint(JSON.stringify([file.slice(0, prefix), file.slice(file.length - suffix)]));
}

export function inventoryFingerprints(paths, redactor, identity) {
  const hashes = paths.map(file => {
    const masked = redactor.hide(file);
    if (file === masked && !redactor.unsafeDisplayPath(file)) return fingerprint(file);
    const segments = masked.split('[hidden]');
    // Some embedded secrets trigger the path guard but have no safe text mask.
    // In that case, keep no public letters from this name at all.
    const useEdges = segments.length > 1 && !redactor.unsafeDisplayPath(masked);
    const prefix = useEdges ? segments[0].length : 0;
    const suffix = useEdges ? segments.at(-1).length : 0;
    return { privatePath: privateFingerprint(identity, 'inventory path', file),
      prefix, suffix, edges: edgeHash(file, prefix, suffix) };
  });
  // Do not preserve the order of the raw names in the saved inventory.
  const sortKey = entry => entry.privatePath ?? entry;
  return hashes.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const length = value => Number.isSafeInteger(value) && value >= 0;
const guarded = entry => entry && hex(entry.privatePath) && hex(entry.edges) && length(entry.prefix) && length(entry.suffix);
const privateNamesUnknown = 'Hidden letters in file names could not be compared. Files whose names might already have been present are excluded from the new-file count.';

export async function newFileReport(folder, fingerprints, redactor, hidePreviousValue, projectPaths, identity) {
  if (fingerprints === undefined) return [noInventory];
  if (!Array.isArray(fingerprints) || !fingerprints.every(entry => hex(entry) || guarded(entry))) {
    throw new Refusal('The saved file list could not be read. Draw the diagram again to count new files.');
  }
  const baseline = new Set(fingerprints.filter(hex));
  const privatePaths = fingerprints.filter(guarded);
  const privateDigests = new Set(privatePaths.map(entry => entry.privatePath));
  const newPaths = [];
  const withhold = new Set();
  let unknown = false;
  for (const file of projectPaths ?? await codePaths(folder)) {
    if (baseline.has(fingerprint(file))) continue;
    if (privatePaths.length && identity && privateDigests.has(privateFingerprint(identity, 'inventory path', file))) continue;
    const maybePrivate = privatePaths.some(({ prefix, suffix, edges }) => file.length >= prefix + suffix &&
      edgeHash(file, prefix, suffix) === edges);
    if (maybePrivate && !identity) {
      unknown = true;
      continue;
    }
    if (maybePrivate) withhold.add(file);
    newPaths.push(file);
  }
  if (!newPaths.length) return unknown ? [privateNamesUnknown] : [];
  const count = newPaths.length;
  const message = [count + (count === 1 ? ' file is' : ' files are') + ' new since the drawing and on no page.'];
  for (const file of newPaths.slice(0, nameLimit)) {
    const hidden = withhold.has(file) || !validPath(file) || redactor.unsafeDisplayPath(file) || redactor.hide(file) !== file ||
      hidePreviousValue?.(file);
    message.push(hidden ? '[name hidden]' : file);
  }
  if (count > nameLimit) message.push('And ' + (count - nameLimit) + ' more.');
  if (unknown) message.push(privateNamesUnknown);
  return message;
}
