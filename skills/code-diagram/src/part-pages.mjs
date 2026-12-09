// Turn a page list into display fields and proof references. Keep row numbers in
// validation messages, as user-supplied names can contain private information.
import { bindHiddenWords } from './card-checks.mjs';
import { checkBoardReadability } from './board-readability.mjs';
import { databaseLayoutProblem } from './sheet-layout.mjs';
import { prepareGraphOptions } from './graph-board-options.mjs';
import { bindGraphClaims } from './graph-board-claims.mjs';
import { bindLaneClaims, prepareLaneOptions } from './lane-options.mjs';
import { prepareFrontend } from './frontend.mjs';
import { prepareBackend } from './backend.mjs';
import { prepareDeeper } from './deeper.mjs';
import { prepareEndToEnd, resolveEndToEnd } from './end-model.mjs';
import { isKeyName, keyNameLimit } from './key-names.mjs';

const partNames = { frontend: 'Frontend', backend: 'Backend', api: 'API', database: 'Database', keys: 'Keys and secrets' };

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function preparePages(list) {
  const problems = [];
  const proofs = [];
  const functionProofs = new Set();
  const words = [];
  const pages = {};

  function fields(value, allowed, label) {
    if (!object(value)) {
      problems.push(`${label} needs an object with ${allowed.join(', ')}.`);
      return {};
    }
    if (Object.keys(value).some(key => !allowed.includes(key))) {
      problems.push(`${label} only accepts these fields: ${allowed.join(', ')}.`);
    }
    return value;
  }

  function text(value, label) {
    if (typeof value !== 'string' || !value.trim()) {
      problems.push(`${label} needs text.`);
      return '';
    }
    words.push(value);
    return value;
  }

  function rows(value, min, max, label) {
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      problems.push(`${label} needs a list with ${min} to ${max} entries so the page stays readable.`);
      return [];
    }
    return value;
  }

  function unique(names, label) {
    if (new Set(names).size !== names.length) problems.push(`${label} is listed more than once. Give each its own entry.`);
  }

  function proof(value, label) {
    const { file, startLine, endLine } = fields(value, ['file', 'startLine', 'endLine'], label + ' proof');
    // Source validation is shared with the original card reader.
    const index = proofs.length;
    proofs.push({ file, startLine, endLine, title: label, description: 'Source evidence.' });
    return index;
  }

  function box(value, fallback, label) {
    const data = fields(value, ['title', 'description', 'proof'], label);
    const result = {
      title: text(data.title, label + ' title'),
      proof: Object.hasOwn(data, 'proof') ? proof(data.proof, label) : fallback,
    };
    if (Object.hasOwn(data, 'description')) result.description = text(data.description, label + ' description');
    return result;
  }

  function door(value, i) {
    const label = `API row ${i + 1}`;
    const data = fields(value, ['proof', 'caller', 'door', 'check', 'noCheck', 'returns', 'refusal'], label);
    const row = { proof: proof(data.proof, label) };
    for (const name of ['caller', 'door', 'returns']) row[name] = box(data[name], row.proof, label + ' ' + name);
    if (!row.door.description) problems.push(`${label}: give the door a plain description.`);
    if (!/^[A-Z][A-Z0-9_-]*\s+\S/u.test(row.door.title)) {
      problems.push(`${label}: give the door's method followed by its address.`);
    }
    if (Object.hasOwn(data, 'check') === Object.hasOwn(data, 'noCheck')) {
      problems.push(`${label}: supply either a check or a noCheck explanation.`);
    }
    if (Object.hasOwn(data, 'refusal') !== Object.hasOwn(data, 'check')) {
      problems.push(`${label}: a door with a check needs a refusal; a door with no check cannot have one.`);
    }
    for (const name of ['check', 'noCheck', 'refusal']) {
      if (Object.hasOwn(data, name)) row[name] = box(data[name], row.proof, label + ' ' + name);
    }
    return row;
  }

  function keyRow(value, i) {
    const label = `Key row ${i + 1}`;
    const data = fields(value, ['proof', 'key', 'location', 'uses'], label);
    const row = { proof: proof(data.proof, label) };
    for (const name of ['key', 'location', 'uses']) row[name] = box(data[name], row.proof, label + ' ' + name);
    if (!isKeyName(row.key.title)) {
      problems.push(`${label}: give only the key's name in its title.`);
    }
    return row;
  }

  function database(value) {
    const data = fields(value, ['sheets', 'links'], 'Database');
    const ids = new Map();
    const sheets = rows(data.sheets, 1, 32, 'Database sheets').map((input, i) => {
      const label = `Sheet ${i + 1}`;
      const sheet = fields(input, ['id', 'name', 'columns', 'proof'], label);
      const id = 'sheet-' + (i + 1);
      if (typeof sheet.id !== 'string' || !sheet.id.trim() || ids.has(sheet.id)) {
        problems.push(`${label}: give the sheet its own nonempty text id.`);
      }
      ids.set(sheet.id, id);
      const source = proof(sheet.proof, label);
      const columns = rows(sheet.columns, 1, 25, label + ' columns').map((item, j) => {
        const mark = `${label} column ${j + 1}`;
        const col = fields(item, ['name', 'meaning', 'proof'], mark);
        return {
          name: text(col.name, mark + ' name'), meaning: text(col.meaning, mark + ' meaning'),
          proof: Object.hasOwn(col, 'proof') ? proof(col.proof, mark) : source,
        };
      });
      unique(columns.map(col => col.name), label + ' column name');
      return { id, name: text(sheet.name, label + ' name'), columns, proof: source };
    });
    const links = rows(data.links, 0, 30, 'Database links').map((input, i) => {
      const label = `Sheet link ${i + 1}`;
      const link = fields(input, ['from', 'to', 'label', 'proof'], label);
      const from = ids.get(link.from);
      const to = ids.get(link.to);
      if (!from || !to) problems.push(`${label}: both ends must name a sheet id in the list.`);
      else if (from === to) problems.push(`${label}: a link back to the same sheet cannot be drawn clearly.`);
      return { from, to, label: text(link.label, label + ' words'), proof: proof(link.proof, label) };
    });
    const db = { sheets, links };
    if (!problems.length) {
      const problem = databaseLayoutProblem(db);
      if (problem) problems.push(problem);
    }
    return db;
  }

  const input = fields(list.pages, [...Object.keys(partNames), 'endToEnd', 'deeper', 'boards'], 'The pages');
  // Older scrolling lists could only describe the last three parts, even
  // when the approved overview showed a frontend and a backend.
  const hasNewPages = ['frontend', 'backend', 'endToEnd'].some(name => Object.hasOwn(input, name));
  const helpers = { fields, text, rows, proof, unique, problems };
  const overview = Array.isArray(list.overview?.cards) ? list.overview.cards : [];
  for (const [name, title] of Object.entries(partNames)) {
    if (!hasNewPages && (name === 'frontend' || name === 'backend')) continue;
    const found = overview.some(card => card?.title === title && card.status === 'found');
    if (!Object.hasOwn(input, name)) {
      if (found) problems.push(`The first page shows ${title} as found. Supply its page.`);
      continue;
    }
    if (!found) problems.push(`Draw the ${title} page only when its first-page card is found.`);
    if (name === 'frontend') pages.frontend = prepareFrontend(input.frontend, helpers);
    if (name === 'backend') pages.backend = prepareBackend(input.backend, helpers);
    if (name === 'api') {
      pages.api = rows(input.api, 1, 30, 'API doors').map(door);
      unique(pages.api.map(row => row.door.title.trim().replace(/\s+/u, ' ')), 'An API door');
    }
    if (name === 'database') pages.database = database(input.database);
    if (name === 'keys') {
      pages.keys = rows(input.keys, 1, keyNameLimit, 'Keys').map(keyRow);
      // Two services can give different keys the same name. Distinguish their
      // declaration locations, without including either name in a refusal.
      const names = pages.keys.map(row => {
        const { file, startLine, endLine } = proofs[row.key.proof];
        return JSON.stringify([row.key.title, file, startLine, endLine]);
      });
      unique(names, 'A key with the same name and source');
    }
  }
  const options = Object.hasOwn(input, 'boards') ? fields(input.boards, Object.keys(partNames), 'Part boards') : {};
  pages.boards = {};
  for (const kind of Object.keys(partNames)) {
    if (!pages[kind]) {
      if (Object.hasOwn(options, kind)) problems.push('Only supply board choices for a part that has a page.');
      continue;
    }
    // The layout readers rely on valid row ids and endpoints.
    if (problems.length) continue;
    const config = Object.hasOwn(options, kind) ? options[kind] : {};
    if (!object(config)) {
      problems.push(partNames[kind] + ' board choices need an object.');
      continue;
    }
    const { extra, ...placement } = config;
    const extraCards = rows(extra === undefined ? [] : extra, 0, 64, partNames[kind] + ' new board cards').map((item, i) => {
      const label = partNames[kind] + ' board card ' + (i + 1);
      const c = fields(item, ['title', 'description', 'proof'], label);
      return { title: text(c.title, label + ' title'), description: text(c.description, label + ' description'), proof: proof(c.proof, label) };
    });
    const prepare = kind === 'frontend' || kind === 'database' ? prepareGraphOptions : prepareLaneOptions;
    pages.boards[kind] = { ...prepare(kind, placement, input[kind], { ...helpers, extraCount: extraCards.length }), extra: extraCards };
  }
  if (Object.hasOwn(input, 'endToEnd')) {
    pages.endToEnd = prepareEndToEnd(input.endToEnd, pages, helpers);
  }
  if (Object.hasOwn(input, 'deeper')) {
    pages.deeper = prepareDeeper(input.deeper, pages, partNames, helpers, functionProofs);
  }
  return { pages, proofs, functionProofs, words, problems };
}

// Walk only the validated structure above. Source proofs, including inherited
// ones, are shared by index. IDs are generated here and never contain list text.
export function resolvePages(pages, proofs, hide, localIdentity) {
  // A relationship panel also names its endpoints. Preserve changes to their
  // original words when two different names both display as “[hidden]”.
  const names = new Map([
    ...(pages.frontend?.screens || []).map(screen => [screen.id, screen.title]),
    ...(pages.database?.sheets || []).map(sheet => [sheet.id, sheet.name]),
  ]);
  function visit(value, field) {
    if (field === 'proof') return proofs[value];
    if (Array.isArray(value)) return value.map(item => visit(item));
    if (typeof value === 'string') return ['id', 'from', 'to'].includes(field) ? value : hide(value);
    if (value === null || typeof value !== 'object') return value;
    const entries = Object.entries(value);
    const safe = Object.fromEntries(entries.map(([name, item]) => [name, visit(item, name)]));
    if (safe.proof) {
      const hiddenWords = entries.filter(([name, item]) => typeof item === 'string' && safe[name] !== item);
      for (const end of ['from', 'to']) {
        const name = names.get(value[end]);
        if (name && name !== hide(name)) hiddenWords.push([end, name]);
      }
      safe.proof = bindHiddenWords(safe.proof, localIdentity, hiddenWords);
    }
    return safe;
  }
  const { endToEnd, ...parts } = pages;
  const resolved = visit(parts);
  if (endToEnd) resolved.endToEnd = resolveEndToEnd(endToEnd, proofs, hide, localIdentity);
  if (resolved.endToEnd?.board) checkBoardReadability(resolved);
  bindGraphClaims(resolved);
  bindLaneClaims(resolved);
  return resolved;
}
