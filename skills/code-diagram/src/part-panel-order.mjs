// Existing agreements include the panel number and the exact panel wording.
// Walk the original reading order independently of where a board places its cards.
import { frontendGroups } from './frontend-layout.mjs';
import { backendGroups } from './backend-layout.mjs';
import { sheetLayouts } from './sheet-layout.mjs';

export function registerPart(kind, data, register) {
  const add = (item, title = item.title, words = item.description) => register(item, title, words);
  if (kind === 'frontend') {
    for (const piece of data.shared) add(piece);
    for (const page of data.pages) add(page, page.title, page.address + ' — ' + page.description);
    const screens = new Map(data.screens.map(item => [item.id, item]));
    for (const group of frontendGroups(data)) {
      for (const id of group.order ?? group.isolated) {
        add(screens.get(id));
        for (const arrow of group.edges?.filter(item => item.from === id) ?? []) {
          add(arrow, arrow.label || 'Opens', screens.get(id).title + ' → ' + screens.get(arrow.to).title);
        }
      }
    }
  } else if (kind === 'database') {
    const sheets = new Map(data.sheets.map(sheet => [sheet.id, sheet]));
    const groups = sheetLayouts(data);
    for (const group of [...groups.filter(g => g.wires.length), ...groups.filter(g => !g.wires.length)]) {
      for (const [i, id] of group.order.entries()) {
        const sheet = sheets.get(id);
        add(sheet, sheet.name);
        for (const column of sheet.columns) add(column, column.name, column.meaning);
        for (const { link } of group.wires.filter(w => w.lo === i)) {
          add(link, link.label, sheets.get(link.from).name + ' → ' + sheets.get(link.to).name);
        }
      }
    }
  } else if (kind === 'backend') {
    for (const group of backendGroups(data)) {
      for (const { node } of group.slots) {
        add(node.step ?? node.question ?? node.end);
        if (node.no) add(node.no);
      }
    }
  } else {
    for (const row of data) {
      const items = kind === 'api'
        ? [row.caller, row.door, row.check ?? row.noCheck, row.returns, row.refusal]
        : [row.key, row.location, row.uses];
      for (const item of items.filter(Boolean)) add(item);
    }
  }
}
