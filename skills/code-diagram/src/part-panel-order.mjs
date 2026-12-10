// Existing agreements include the panel number and the exact panel wording.
// Walk the original reading order independently of where a board places its cards.
// Each box also names its role on its board, such as a check or an open door,
// and what it belongs to: the door a check guards, the sheet a column sits in,
// the key a use reads, the question a stop answers, the screens an arrow joins.
// The same words can say the opposite in another place, so the place is part of
// what the reader agreed with. Two owners can share a title and even a line, so
// each owner is known by its name tag, its title and words, its file and the
// text of its lines. When the same declaration appears twice, its position
// and the local revision of its file distinguish those occurrences. A unique
// declaration can move freely.
import { createHash } from 'node:crypto';
import { frontendGroups } from './frontend-layout.mjs';
import { backendGroups } from './backend-layout.mjs';
import { sheetLayouts } from './sheet-layout.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// [title, file, first line, last line] tells the reader where the owner is.
const anchor = (title, item) => [title, item.proof.file, item.proof.startLine, item.proof.endLine];
function identity(title, item, id) {
  const { proof } = item;
  const evidence = [title, id ?? null, item.description ?? null, proof.file, proof.lines];
  if (proof.letters !== undefined) evidence.push(['letters', proof.letters]);
  if (proof.repeated) evidence.push(['occurrence', proof.startLine, proof.repeatedFile]);
  return digest(evidence);
}

export function registerPart(kind, data, register) {
  // `of` is the owner's title, or null when the place needs none; `owners` are
  // [title, item, name tag] for each owner. The fingerprint gets the owners'
  // identities, the saved place their anchors.
  const add = (role, item, title = item.title, words = item.description, of, owners = []) => {
    if (of === undefined && !owners.length) return register(item, title, words, [kind + ':' + role], [kind + ':' + role]);
    return register(item, title, words, [kind + ':' + role, of ?? null, owners.map(owner => identity(...owner))],
      [kind + ':' + role, of ?? null, owners.map(([name, owner]) => anchor(name, owner))],
      kind === 'keys' ? owners[0][1] : undefined);
  };
  if (kind === 'frontend') {
    for (const piece of data.shared) add('shared', piece);
    for (const page of data.pages) add('page', page, page.title, page.address + ' — ' + page.description);
    const screens = new Map(data.screens.map(item => [item.id, item]));
    for (const group of frontendGroups(data)) {
      for (const id of group.order ?? group.isolated) {
        add('screen', screens.get(id));
        for (const arrow of group.edges?.filter(item => item.from === id) ?? []) {
          const [from, to] = [screens.get(id), screens.get(arrow.to)];
          add('opens', arrow, arrow.label || 'Opens', from.title + ' → ' + to.title, null, [[from.title, from, from.id], [to.title, to, to.id]]);
        }
      }
    }
  } else if (kind === 'database') {
    const sheets = new Map(data.sheets.map(sheet => [sheet.id, sheet]));
    const groups = sheetLayouts(data);
    for (const group of [...groups.filter(g => g.wires.length), ...groups.filter(g => !g.wires.length)]) {
      for (const [i, id] of group.order.entries()) {
        const sheet = sheets.get(id);
        add('sheet', sheet, sheet.name);
        for (const column of sheet.columns) add('column', column, column.name, column.meaning, sheet.name, [[sheet.name, sheet, sheet.id]]);
        for (const { link } of group.wires.filter(w => w.lo === i)) {
          const [from, to] = [sheets.get(link.from), sheets.get(link.to)];
          add('link', link, link.label, from.name + ' → ' + to.name, null, [[from.name, from, from.id], [to.name, to, to.id]]);
        }
      }
    }
  } else if (kind === 'backend') {
    for (const group of backendGroups(data)) {
      for (const { node } of group.slots) {
        const role = ['step', 'question', 'end'].find(name => node[name]);
        add(role, node[role]);
        if (node.no) add('stop', node.no, undefined, undefined, node.question.title, [[node.question.title, node.question, node.id]]);
      }
    }
  } else {
    for (const row of data) {
      const items = kind === 'api'
        ? [['caller', row.caller], ['door', row.door], row.check ? ['check', row.check] : ['no-check', row.noCheck],
          ['returns', row.returns], ['refusal', row.refusal]]
        : [['key', row.key], ['location', row.location], ['uses', row.uses]];
      const owner = kind === 'api' ? row.door : row.key;
      for (const [role, item] of items) {
        if (item) add(role, item, undefined, undefined, item === owner ? undefined : owner.title, item === owner ? [] : [[owner.title, owner, owner.id]]);
      }
    }
  }
}
