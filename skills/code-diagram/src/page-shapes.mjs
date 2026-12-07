import { sheetLayouts } from './sheet-layout.mjs';
import { renderFrontend } from './frontend.mjs';
import { renderBackend } from './backend.mjs';

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const apiLabels = ['Who knocks', 'The door', 'Check', 'Comes back', 'Refused with'];
const keyLabels = ['The key', 'Where it lives', 'Who uses it'];

function headings(labels, kind) {
  return `<div class="shape-headings ${kind}-grid">${labels.map((label, i) =>
    `<span style="grid-column:${i * 2 + 1}">${label}</span>`).join('')}</div>`;
}

function cell(item, label, kind, box) {
  const openWords = kind === 'open' ? `<span><span class="box-title">${escape(item.title)}</span>
    ${item.description ? `<span class="box-description">${escape(item.description)}</span>` : ''}</span>` : undefined;
  return `<div class="shape-cell cell-${kind}">
    <span class="mobile-label">${label}</span>
    ${box(item.title, item.description, item.proof, 'shape-box shape-' + kind, openWords, item)}
  </div>`;
}

function arrow(kind, words = '') {
  return `<span class="connector connector-${kind}" aria-hidden="true">${words && `<b>${words}</b>`}</span>`;
}

function apiRows(rows, box) {
  return headings(apiLabels, 'api') + rows.map(row =>
    `<div class="api-grid api-row ${row.check ? 'checked-door' : 'open-door'}">
    ${cell(row.caller, apiLabels[0], 'caller', box)}${arrow('entry')}
    ${cell(row.door, apiLabels[1], 'door', box)}${arrow('into')}
    ${cell(row.check || row.noCheck, apiLabels[2], row.check ? 'question' : 'open', box)}
    ${arrow('pass', row.check ? 'yes' : '')}${cell(row.returns, apiLabels[3], 'returns', box)}
    ${row.check ? `<span class="fail-drop" aria-hidden="true"><b>no</b></span><span class="fail-run" aria-hidden="true"></span>
      <span class="fail-rise" aria-hidden="true"></span>${cell(row.refusal, apiLabels[4], 'refusal', box)}` : ''}
  </div>`).join('');
}

function keyRows(rows, box) {
  return headings(keyLabels, 'key') + rows.map(row =>
    `<div class="key-grid key-row">${cell(row.key, keyLabels[0], 'key', box)}${arrow('entry')}
    ${cell(row.location, keyLabels[1], 'location', box)}${arrow('into')}
    ${cell(row.uses, keyLabels[2], 'uses', box)}</div>`).join('');
}

function sheetCard(sheet, box) {
  const name = box(sheet.name, undefined, sheet.proof, 'sheet-name',
    `<span>${escape(sheet.name)}</span><small>SHEET</small>`, sheet);
  const columns = sheet.columns.map(col => box(col.name, col.meaning, col.proof, 'sheet-column',
    `<span>${escape(col.name)}</span><span>${escape(col.meaning)}</span>`));
  return `<div class="sheet-card">${name}${columns.join('')}</div>`;
}

function positions(desktop, row, span = 1, extra = '') {
  const grid = desktop ? `--x:${desktop[0]};--y:${desktop[1]};` : '';
  return `style="${grid}${extra}--row:${row};--span:${span}"`;
}

// Assign each incident wire its own place on the edge of a sheet. The reserved
// rows grow with the card, so a sheet with many columns cannot obscure its wires.
function portRows(plan) {
  const sheets = [];
  let next = 1;
  for (const [i, id] of plan.order.entries()) {
    const start = next;
    const incoming = plan.wires.filter(w => w.hi === i);
    const outgoing = plan.wires.filter(w => w.lo === i);
    for (const w of incoming) { w.bottomPort = next + 1; next += 2; }
    for (const w of outgoing) { w.topPort = next + 1; next += 2; }
    next = Math.max(next, start + 1);
    sheets.push({ id, start, span: next - start });
    for (const w of outgoing) w.labelRow = next++;
    next++;
  }
  return sheets;
}

function rail(wire) {
  const col = wire.lane + 3;
  const across = (row, css) => `<i aria-hidden="true" class="rail across ${css}"
    style="grid-row:${row};grid-column:2/${col}"></i>`;
  return across(wire.topPort, wire.down ? '' : 'wire-end') +
    across(wire.bottomPort, wire.down ? 'wire-end' : '') +
    across(wire.labelRow, 'label-lead') +
    `<i aria-hidden="true" class="rail along" style="grid-row:${wire.topPort}/${wire.bottomPort};grid-column:${col}"></i>`;
}

// On wide screens, put two sheets across a band. Their ports face the central
// corridor. Only the last track in a band grows with a tall sheet's field list.
function pairedBands(group, slots, hand) {
  const tracks = [];
  let row = 1;
  for (let i = 0; i < slots.length; i += 2) {
    const top = row;
    for (let j = i; j < Math.min(i + 2, slots.length); j++) {
      const right = j !== i;
      for (const w of group.wires.filter(w => w.hi === j)) w.end = { row: row++, right };
      for (const w of group.wires.filter(w => w.lo === j)) w.start = { row: row++, right };
      slots[j].pair = { top, column: right ? group.lanes + 4 : 1, portHeight: (row - top) * 40 + 8 };
    }
    // Hand lettering can wrap to additional lines. Grow the label's own
    // track so the horizontal connector continues directly beneath it.
    const portTrack = hand ? 'minmax(56px,max-content)' : '40px';
    tracks.push(`repeat(${row - top},${portTrack}) auto 32px`);
    for (const slot of slots.slice(i, i + 2)) slot.pair.end = row + 1;
    row += 2;
  }
  return tracks.join(' ');
}

function pairedWire(wire, lanes) {
  const lane = 3 + wire.lane;
  const across = (port, isEnd) => {
    const columns = port.right ? `${lane}/${4 + lanes}` : `2/${lane}`;
    const tip = isEnd ? (port.right ? ' tip-right' : ' wire-end') : '';
    return `<i aria-hidden="true" class="pair-wire pair-across${tip}" style="grid-row:${port.row};grid-column:${columns}"></i>`;
  };
  return across(wire.start, !wire.down) + across(wire.end, wire.down) +
    `<i aria-hidden="true" class="pair-wire pair-along" style="grid-column:${lane};grid-row:${wire.start.row + 1}/${wire.end.row + 1}"></i>`;
}

function relationship(wire, grid, byId, box, lanes) {
  const { link } = wire;
  let middle, direction = '';
  if (grid) {
    const [x, y] = grid.get(link.from);
    const [toX, toY] = grid.get(link.to);
    middle = [(x + toX) / 2, (y + toY) / 2];
    direction = toX > x ? 'east' : toX < x ? 'west' : toY > y ? 'south' : 'north';
  }
  const description = `${byId.get(link.from).name} → ${byId.get(link.to).name}`;
  const pairStyle = wire.start ? `--pair-row:${wire.start.row};--pair-column:${wire.start.right ? 3 + lanes : 2};` : '';
  return `<div class="sheet-link ${direction} ${wire.down ? 'down' : 'up'}"
    ${positions(middle, wire.labelRow, 1, pairStyle)}>${box(link.label, description, link.proof, 'link-name',
      `<span>${escape(link.label)}</span>`)}
    </div>${rail(wire)}${wire.start ? pairedWire(wire, lanes) : ''}`;
}

function databaseGraph(data, box, hand) {
  const byId = new Map(data.sheets.map(sheet => [sheet.id, sheet]));
  const groups = sheetLayouts(data);
  const connected = groups.filter(g => g.wires.length);
  const diagrams = connected.map(group => {
    const slots = portRows(group);
    const bands = group.grid ? '' : pairedBands(group, slots, hand);
    const pieces = slots.map(({ id, start, span, pair }, i) => {
      const pairStyle = pair
        ? `--pair-row:${pair.top}/${pair.end};--pair-column:${pair.column};--ports:${pair.portHeight}px;` : '';
      return `<div class="sheet-slot" ${positions(group.grid?.get(id), start, span, pairStyle)}>${sheetCard(byId.get(id), box)}</div>` +
        group.wires.filter(w => w.lo === i).map(w => relationship(w, group.grid, byId, box, group.lanes)).join('');
    });
    const width = group.grid ? Math.max(...[...group.grid.values()].map(([x]) => x)) : 1;
    const columnSizes = Array.from({ length: width }, (_, i) => i % 2 ? 'minmax(64px,.5fr)' : 'minmax(0,1fr)').join(' ');
    return `<div class="sheet-group${group.grid ? ' adjacent' : ' paired'}${group.lanes === 1 ? ' chain' : ''}"
      style="--bands:${bands};--lanes:${group.lanes};--columns:${columnSizes}">${pieces.join('')}</div>`;
  });
  const isolated = groups.filter(g => !g.wires.length).map(g => sheetCard(byId.get(g.order[0]), box));
  if (isolated.length) diagrams.push(`<div class="single-sheets">${isolated.join('')}</div>`);
  return `<div class="sheet-diagram">${diagrams.join('')}</div>`;
}

export function renderShape(kind, data, box, hand) {
  if (kind === 'frontend') return renderFrontend(data, box);
  if (kind === 'backend') return renderBackend(data, box, hand);
  if (kind === 'api') return apiRows(data, box);
  if (kind === 'keys') return keyRows(data, box);
  return databaseGraph(data, box, hand);
}
