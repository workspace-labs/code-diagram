// The same plan places a desktop graph and reserves its narrow-screen wire lanes.
function neighboursOf({ sheets, links }) {
  const adjacent = new Map(sheets.map(sheet => [sheet.id, new Set()]));
  for (const { from, to } of links) {
    adjacent.get(from).add(to);
    adjacent.get(to).add(from);
  }
  return adjacent;
}

function visit(start, adjacent) {
  const seen = new Set([start]);
  const order = [start];
  for (const id of order) {
    const next = [...adjacent.get(id)].sort((a, b) => adjacent.get(a).size - adjacent.get(b).size);
    for (const other of next) {
      if (seen.has(other)) continue;
      seen.add(other);
      order.push(other);
    }
  }
  return order;
}

function lanesFor(order, links) {
  const positions = new Map(order.map((id, i) => [id, i]));
  const wires = links.map(link => {
    const from = positions.get(link.from);
    const to = positions.get(link.to);
    return { link, lo: Math.min(from, to), hi: Math.max(from, to), down: from < to };
  }).sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  const ends = [];
  for (const wire of wires) {
    let lane = ends.findIndex(end => end <= wire.lo);
    if (lane < 0) lane = ends.length;
    ends[lane] = wire.hi;
    wire.lane = lane;
  }
  return { order, wires, lanes: ends.length };
}

// Try to fit small graphs onto up to three card columns, with each relationship
// in the empty cell between its two neighbours. Bounded search keeps draw time predictable.
function adjacentGrid(order, adjacent, links) {
  const uniqueEdges = new Set(links.map(({ from, to }) => JSON.stringify([from, to].sort())));
  if (uniqueEdges.size !== links.length) return;
  const positions = new Map();
  const occupied = new Set();
  let remaining = 4000;
  function place(index) {
    if (index === order.length) return true;
    if (--remaining < 0) return false;
    const neighbours = [...adjacent.get(order[index])].filter(id => positions.has(id)).map(id => positions.get(id));
    const candidates = neighbours.length
      ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [neighbours[0][0] + dx, neighbours[0][1] + dy])
      : [[0, 0], [1, 0], [2, 0]];
    for (const [x, y] of candidates) {
      const slot = x + ',' + y;
      if (x < 0 || x > 2 || occupied.has(slot) ||
          neighbours.some(([nx, ny]) => Math.abs(nx - x) + Math.abs(ny - y) !== 1)) continue;
      positions.set(order[index], [x, y]);
      occupied.add(slot);
      if (place(index + 1)) return true;
      occupied.delete(slot);
      positions.delete(order[index]);
    }
    return false;
  }
  if (!place(0)) return;
  const values = [...positions.values()];
  const left = Math.min(...values.map(([x]) => x));
  const top = Math.min(...values.map(([, y]) => y));
  return new Map([...positions].map(([id, [x, y]]) => [id, [2 * (x - left) + 1, 2 * (y - top) + 1]]));
}

export function sheetLayouts(database) {
  const adjacent = neighboursOf(database);
  const todo = new Set(adjacent.keys());
  const groups = [];
  for (const id of todo) {
    const members = visit(id, adjacent);
    for (const member of members) todo.delete(member);
    const memberSet = new Set(members);
    const links = database.links.filter(link => memberSet.has(link.from));
    // Start from every member to avoid treating an inconvenient list order as congestion.
    const plans = members.map(start => lanesFor(visit(start, adjacent), links));
    const best = plans.sort((a, b) => a.lanes - b.lanes)[0];
    const grid = adjacentGrid(best.order, adjacent, links);
    groups.push({ ...best, grid });
  }
  return groups;
}

export function databaseLayoutProblem(database) {
  if (sheetLayouts(database).some(group => group.lanes > 3)) {
    return 'Too many sheet links cross the same gap. Draw a smaller group of related sheets so the arrows stay readable.';
  }
}
