import { Refusal } from './refusal.mjs';
import { routeEdges } from './end-routes.mjs';
import { handCardHeight } from './hand-card-size.mjs';

export const bandNames = {
  people: 'Who uses it', screens: 'The screens', server: 'The server', saved: 'What is saved',
};

export function layoutRefusal(reason) {
  return new Refusal('1. ' + reason + ' Name fewer boxes or fewer paths on End to end.');
}

// Work in eight-pixel squares. A question and its stop share one slot, so the
// downward branch stays directly under its question in both arrangements.
function groupBySlot(slots, field) {
  const groups = new Map();
  for (const slot of slots) {
    if (!groups.has(slot[field])) groups.set(slot[field], []);
    groups.get(slot[field]).push(slot);
  }
  return groups;
}

function slotsFor(graph, band) {
  const nodes = graph.nodes.filter(n => n.band === band && n.kind !== 'stop');
  const slots = new Map(nodes.map(node => [node.id, { node, level: 0, row: 0 }]));
  for (const e of graph.edges.filter(e => e.kind === 'no')) {
    const slot = slots.get(e.from);
    if (slot) slot.stop = graph.nodes.find(n => n.id === e.to);
  }
  if (band !== 'server') return [...slots.values()];

  const onward = graph.edges.filter(e => slots.has(e.from) && slots.has(e.to));
  // Longest distance from an entry puts a join to the right of every parent.
  for (let i = 0; i < nodes.length; i++) {
    let changed = false;
    for (const { from, to } of onward) {
      const before = slots.get(from), after = slots.get(to);
      if (before.level >= after.level) {
        after.level = before.level + 1;
        changed = true;
      }
    }
    if (!changed) break;
    if (i === nodes.length - 1) throw layoutRefusal('The server paths circle back through the same boxes.');
  }
  const levels = groupBySlot(slots.values(), 'level');
  const usedRows = new Set();
  for (const group of levels.values()) {
    const occupied = new Set();
    for (const slot of group) {
      let row = slot.node.paths[0] ?? 0;
      while (occupied.has(row)) row++;
      usedRows.add(row);
      occupied.add(row);
      slot.row = row;
    }
  }
  const ordered = [...usedRows].sort((a,b) => a-b);
  for (const slot of slots.values()) slot.row = ordered.indexOf(slot.row);
  return [...slots.values()];
}

function place(graph, groups, phone, original) {
  const columns = Math.max(1, ...groups.server.map(slot => slot.level + 1));
  if (columns > 10) throw layoutRefusal('The server paths need too many steps across the page.');
  const width = phone ? 44 : Math.max(120, 6 + columns * 25);
  const bandsById = new Map(graph.nodes.map(node => [node.id,node.band]));
  const bypasses = graph.edges.filter(({from,to}) =>
    [bandsById.get(from),bandsById.get(to)].includes('saved') &&
    [bandsById.get(from),bandsById.get(to)].some(b => b === 'people' || b === 'screens'));
  // Leave outside rails only when a path actually skips the server.
  const serverInset = bypasses.length ? Math.min(8,2 + Math.ceil(bypasses.length/2)) : 0;
  const cardGap = 5;
  function rowsNeeded(node, w) {
    if (!original) return 8;
    // The wider drawing switches to the phone layout below 9.5px per column.
    // A 320px phone leaves at least 6.1px after page padding and a scrollbar.
    const width = w * (phone ? 6.1 : 9.5) - (node.kind === 'check' ? 42 : 32);
    const pixels = handCardHeight(original(node.id), width, 24);
    // Even rows put the side ports of a straight run on grid intersections.
    return 2 * Math.ceil(pixels / 16);
  }
  const cards = new Map(), bands = [];
  let y = 1;
  for (const [band, group] of Object.entries(groups)) {
    if (!group.length) continue;
    const start = y;
    const frameX = band === 'server' ? serverInset : 0;
    const frameWidth = width - 2*frameX;
    const heading = { x: frameX + 3, y: start + 1, w: 15, h: 2 };
    y += 5;
    let rows;
    if (phone) {
      rows = [...group].sort((a,b) => a.row-b.row || a.level-b.level).map(slot => [slot]);
    } else if (band === 'server') {
      rows = [...groupBySlot(group, 'row')].sort(([a],[b]) => a-b).map(([,row]) => row);
    } else {
      const across = Math.max(1, Math.floor((width - 4) / 26));
      rows = [];
      for (let i = 0; i < group.length; i += across) rows.push(group.slice(i, i+across));
    }
    for (const row of rows) {
      const serverRow = !phone && band === 'server';
      const pitch = Math.floor((frameWidth - 6) / (serverRow ? columns : row.length));
      const w = phone ? 24 : Math.min(serverRow ? 24 : 36, pitch - 5);
      const cardHeight = Math.max(...row.map(slot => rowsNeeded(slot.node, w)));
      const stops = row.filter(slot => slot.stop);
      const stopHeight = Math.max(0, ...stops.map(slot => rowsNeeded(slot.stop, w)));
      for (const [i, slot] of row.entries()) {
        const col = serverRow ? slot.level : i;
        const x = phone ? 10 : frameX + 3 + col * pitch + Math.floor((pitch - w) / 2);
        cards.set(slot.node.id, { x, y, w, h: cardHeight });
        if (slot.stop) cards.set(slot.stop.id, { x, y: y + cardHeight + cardGap, w, h: stopHeight });
      }
      y += cardHeight + cardGap;
      if (stops.length) y += stopHeight + cardGap;
    }
    bands.push({ band, heading, x:frameX, w:frameWidth, y:start, h:y-start-2 });
    y += 1;
  }
  const plan = { w:width, h:y, cards, bands };
  const wires = routeEdges(graph.edges, plan, phone);
  return { ...plan, wires };
}

export function endLayouts(graph, original) {
  if (graph.nodes.length > 80 || graph.edges.length > 96)
    throw layoutRefusal('There are too many connections for one readable diagram.');
  const groups = Object.fromEntries(Object.keys(bandNames).map(band => [band, slotsFor(graph, band)]));
  return { wide:place(graph, groups, false, original), phone:place(graph, groups, true, original) };
}
