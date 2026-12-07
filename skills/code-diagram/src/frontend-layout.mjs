// Reserve separate grid tracks for cards, labels and wires. A screen with
// several destinations sends one wire into the gutter, then branches from it.
function walk(start, neighbours, depthFirst) {
  const order = [];
  const seen = new Set([start]);
  const pending = [start];
  while (pending.length) {
    const id = depthFirst ? pending.pop() : pending.shift();
    order.push(id);
    for (const next of neighbours.get(id)) {
      if (seen.has(next)) continue;
      pending.push(next);
      seen.add(next);
    }
  }
  return order;
}

function place(order, arrows, across) {
  const nodes = new Map(order.map((id, i) => [id, { band: Math.floor(i / across), side: i % across }]));
  const bands = Array.from({ length: Math.ceil(order.length / across) }, () => []);
  const sources = new Map();
  for (const arrow of arrows) {
    if (!sources.has(arrow.from)) sources.set(arrow.from, []);
    sources.get(arrow.from).push(arrow);
  }
  function port(id) {
    const node = nodes.get(id);
    const p = { side: node.side };
    bands[node.band].push(p);
    return p;
  }
  const groups = [];
  for (const [source, links] of sources) {
    const start = port(source);
    const direct = links.length === 1 && nodes.get(source).band === nodes.get(links[0].to).band;
    const ends = links.map(arrow => {
      const end = direct ? start : port(arrow.to);
      return { arrow, end, side: nodes.get(arrow.to).side };
    });
    groups.push({ source, start, ends, direct });
  }
  let nextRow = 1;
  let minY = 0;
  const tracks = [];
  function track(height, fixed = false) {
    tracks.push(fixed ? height + 'px' : `minmax(${height}px,auto)`);
    minY += height;
    return nextRow++;
  }
  for (const [index, ports] of bands.entries()) {
    const first = nextRow;
    track(8);
    for (const p of ports) {
      p.row = track(36);
      p.minY = minY;
    }
    track(16);
    track(16, true);
    for (const id of order.slice(index * across, (index + 1) * across)) {
      nodes.get(id).rows = [first, nextRow - 1];
    }
  }
  const laneEnds = [];
  const trunks = groups.filter(g => !g.direct).map(g => {
    const ports = [g.start, ...g.ends.map(e => e.end)].sort((a, b) => a.row - b.row);
    return { group: g, top: ports[0], bottom: ports.at(-1) };
  }).sort((a, b) => a.top.row - b.top.row);
  for (const trunk of trunks) {
    // Leave visible daylight between unrelated spines. The distance uses
    // row minima, so wrapping a label can only increase the final gap.
    let lane = laneEnds.findIndex(end => trunk.top.minY - end >= 96);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = trunk.bottom.minY;
    trunk.group.lane = lane;
  }
  const lanes = laneEnds.length;
  const right = lanes + 3;
  const rightCard = right + 1;
  for (const node of nodes.values()) node.column = node.side ? rightCard : 1;

  const marks = new Map();
  const lines = [];
  const crossings = [];
  function arm(row, left, right, from, { to, head, start } = {}) {
    lines.push({ row, column: left + '/' + right, from, to, head, start });
    for (const trunk of trunks) {
      const column = 3 + trunk.group.lane;
      if (trunk.group.source !== from && left < column && column < right &&
          trunk.top.row < row && row < trunk.bottom.row) {
        crossings.push({ row, column });
      }
    }
  }
  for (const { group, top, bottom } of trunks) {
    const lane = 3 + group.lane;
    lines.push({ from: group.source, row: (top.row + 1) + '/' + (bottom.row + 1), column: lane, upright: true });
  }
  for (const group of groups) {
    const lane = 3 + group.lane;
    if (!group.direct) {
      const side = group.start.side;
      arm(group.start.row, side ? lane : 2, side ? rightCard : lane, group.source, { start: side ? 'right' : 'left' });
    }
    for (const { arrow, end, side } of group.ends) {
      const head = side ? 'right' : 'left';
      const left = group.direct || !side ? 2 : lane;
      const last = group.direct || side ? rightCard : lane;
      const start = group.direct ? (side ? 'left' : 'right') : undefined;
      arm(end.row, left, last, group.source, { to: arrow.to, head, start });
      // Even a direct wire crossing the whole corridor keeps its words
      // and proof mark in the outer track beside its destination.
      marks.set(arrow, { row: end.row, column: side ? right : 2 });
    }
  }
  return { nodes, lines, marks, crossings, tracks: tracks.join(' '), lanes };
}

export function frontendGroups({ screens, arrows }) {
  const neighbours = new Map(screens.map(s => [s.id, new Set()]));
  for (const { from, to } of arrows) {
    neighbours.get(from).add(to);
    neighbours.get(to).add(from);
  }

  const groups = [];
  const remaining = new Set(neighbours.keys());
  for (const first of remaining) {
    const bfs = walk(first, neighbours, false);
    for (const member of bfs) remaining.delete(member);
    if (bfs.length === 1) {
      if (!groups.at(-1)?.isolated) groups.push({ isolated: [] });
      groups.at(-1).isolated.push(first);
      continue;
    }
    const members = new Set(bfs);
    const edges = arrows.filter(a => members.has(a.from));
    // Keep the landing screen first. Try the supplied order and two traversals
    // before declining a graph for congestion.
    const options = [screens.map(s => s.id).filter(id => members.has(id)), bfs, walk(first, neighbours, true)];
    const plans = options.map(order => {
      const wide = place(order, edges, 2);
      const narrow = place(order, edges, 1);
      return { order, edges, wide, narrow, lanes: Math.max(wide.lanes, narrow.lanes) };
    });
    groups.push(plans.sort((a, b) => a.lanes - b.lanes || a.wide.lanes - b.wide.lanes)[0]);
  }
  return groups;
}
