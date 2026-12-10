import { access } from 'node:fs/promises';
import path from 'node:path';
import { diagramLooks } from './look-files.mjs';

// The four looks are one drawing. Any of them can be chosen for a check, so the
// set is found from the chosen file itself: its look, its own filename and the
// filenames its look switcher links to. The switcher must link to exactly the
// files the drawing tool names for that set.

const classes = ['', 'light', 'by-hand', 'light by-hand'];
const suffixes = ['', '-light-clean', '-dark-by-hand', '-light-by-hand'];

export function lookIndex(html) {
  const tag = html.match(/<html lang="en"(?: class="([^"]*)")?>/u);
  return tag ? classes.indexOf(tag[1] ?? '') : -1;
}

// Light By hand links to the two middle looks only. Its sealed filename record
// lets it verify Dark Clean even when neither of those files is present.
const darkNamePattern = /<template id="dark-clean-name">([^<]*)<\/template>/u;

export function darkNameRecord(name) {
  return name ? '<template id="dark-clean-name">' + encodeURIComponent(name) + '</template>' : '';
}

export function savedDarkName(html) {
  const record = html.match(darkNamePattern);
  return record ? siblingName(record[1], path) : undefined;
}

export function nameDarkLook(html, name) {
  const next = darkNameRecord(name);
  if (darkNamePattern.test(html)) return html.replace(darkNamePattern, () => next);
  return html.replace('<meta charset="utf-8">', tag => tag + next);
}

function siblingName(encoded, paths) {
  let name;
  try {
    name = decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
  if (!name || name === '.' || name === '..' || name.includes('\0') || paths.basename(name) !== name) return undefined;
  if (paths.sep === '\\' && name.includes(':')) return undefined;
  return name;
}

export function linkTargets(html, paths = path) {
  const nav = html.match(/<nav class="look-links"[\s\S]*?<\/nav>/u)?.[0] ?? '';
  return Array.from(nav.matchAll(/ href="\.\/([^"]*)"/gu), ([, target]) => siblingName(target, paths))
    .filter(name => name !== undefined);
}

function setFor(folder, dark) {
  try {
    return diagramLooks(path.join(folder, dark));
  } catch {
    return undefined;
  }
}

// Possible Dark Clean names behind a look's filename: its stem with the same
// extension, with none, with .html or .htm.
function darkNames(name, index) {
  const { name: stem, ext } = path.parse(name);
  if (!stem.endsWith(suffixes[index]) || stem.length === suffixes[index].length) return [];
  const root = stem.slice(0, -suffixes[index].length);
  return [root + ext, root, root + '.html', root + '.htm'];
}

// Every set the chosen file can belong to: its own name fits the set and its
// switcher is exactly the one the drawing tool writes for it. A Light By hand
// file links only to Light Clean and Dark By hand, so it can fit several Dark
// Clean names; the caller keeps the one its present looks agree with.
// `genuine` says whether the switcher is a real one for any set, as a renamed
// file saved on its own still has.
export function lookSets(file, html, nearby = []) {
  const index = lookIndex(html);
  const targets = linkTargets(html);
  if (index < 0) return { sets: [], targets, genuine: false };
  const folder = path.dirname(file);
  const { base } = path.parse(file);
  // A Dark Clean name with any extension is named in the switchers of the looks
  // beside it (`nearby`), when they are there.
  const recorded = savedDarkName(html);
  if (darkNamePattern.test(html) && !recorded) return { sets: [], targets, genuine: false };
  const own = index === 0 ? [base] : [...darkNames(base, index), ...targets, ...nearby];
  if (recorded) own.unshift(recorded);
  const sets = [];
  for (const dark of new Set(own)) {
    const looks = setFor(folder, dark);
    if (looks && looks[index].filename === base && html.includes(looks[index].links)) sets.push({ looks, index });
  }
  const elsewhere = new Set(targets.flatMap(target => [target, ...[1, 2, 3].flatMap(i => darkNames(target, i))]));
  const genuine = sets.length > 0 || [...elsewhere].some(dark => {
    const looks = setFor(folder, dark);
    return looks && html.includes(looks[index].links);
  });
  return { sets, targets, genuine, recorded };
}

export async function anyExists(folder, names) {
  for (const name of names) {
    try {
      await access(path.join(folder, name));
      return true;
    } catch {
      // Absent: a file saved on its own.
    }
  }
  return false;
}
