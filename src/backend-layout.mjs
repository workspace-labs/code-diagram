// Lay out each set of successful ends as its own diagram. Walk backwards from
// the ends so every incoming branch gets a disjoint band of rows.
export function backendGroups({ nodes, paths }) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const groups = new Map();
  for (const path of paths) {
    const key = path.ends.map(n => n.id).sort().join(',');
    if (!groups.has(key)) groups.set(key, { paths: [], ends: path.ends.map(n => byId.get(n.id)) });
    groups.get(key).paths.push(path);
  }
  return [...groups.values()].map(group => place(group, byId));
}

const stepWidth = 156;
const stepHeight = 80;
const stopHeight = 60;
const columnPitch = 204;

function place({ paths, ends }, byId) {
  const before = new Map();
  const names = new Map();
  for (const path of paths) {
    names.set(path.steps[0].id, path.name);
    path.steps.forEach(({ id }, index) => {
      const next = path.steps[index + 1]?.id ?? 'outputs';
      if (!before.has(next)) before.set(next, new Set());
      before.get(next).add(id);
    });
  }
  const columns = Math.max(...paths.map(path => path.steps.length)) + 1;
  const slots = [];
  const edges = [];
  let leaves = 0;
  function visit(id, column) {
    const children = [...(before.get(id) ?? [])].map(child => visit(child, column - 1));
    const lane = children.length ? (children[0].lane + children.at(-1).lane) / 2 : leaves++;
    const slot = { node: byId.get(id), name: names.get(id), column, lane };
    if (id !== 'outputs') {
      slots.push(slot);
      for (const child of children) edges.push({ from: child, to: slot });
    }
    return id === 'outputs' ? { ...slot, children } : slot;
  }
  const tail = visit('outputs', columns - 1);
  ends.forEach((node, i) => {
    const slot = { node, column: tail.column, lane: tail.lane, offset: (i - (ends.length - 1) / 2) * 104 };
    slots.push(slot);
    for (const child of tail.children) edges.push({ from: child, to: slot });
  });
  function centerY(slot) { return slot.lane * 224 + (slot.offset ?? 0); }
  const top = 8 - Math.min(...slots.map(slot => centerY(slot) - stepHeight / 2 - (slot.name ? 40 : 0)));
  for (const slot of slots) {
    slot.wide = { x: slot.column * columnPitch, y: top + centerY(slot) - stepHeight / 2, w: stepWidth, h: stepHeight };
  }
  const wide = {
    w: (columns - 1) * columnPitch + stepWidth,
    h: Math.max(...slots.map(slot => slot.wide.y + stepHeight + (slot.node.no ? 32 + stopHeight : 0))) + 8,
    wires: [],
  };
  for (const { from, to } of edges) {
    const x = from.wide.x + stepWidth, y = from.wide.y + stepHeight / 2;
    const tx = to.wide.x, ty = to.wide.y + stepHeight / 2, mid = (x + tx) / 2;
    wide.wires.push({ points: [[x,y],[mid,y],[mid,ty],[tx,ty]], yes: from.node.no && [x + 9, y - 12] });
  }
  const narrow = placeNarrow(slots, edges);
  for (const slot of slots.filter(slot => slot.node.no)) {
    for (const [plan, mode] of [[wide, 'wide'], [narrow, 'narrow']]) {
      const { x, y, w, h } = slot[mode];
      const middle = x + w / 2, bottom = y + h;
      slot[mode].stop = { x, y: bottom + 32, w, h: stopHeight };
      plan.wires.push({ points: [[middle,bottom],[middle,bottom + 32]], no: [middle + 8, bottom + 12] });
    }
  }
  return { slots, wide, narrow, columns };
}

// Stack the same boxes on phones. Straight runs go down the middle. A yes
// bypassing a stop or a branch joining a later box uses the outside gutter.
function placeNarrow(slots, edges) {
  let nextY = 8;
  const railEdges = [];
  const positions = new Map(slots.map((slot, index) => [slot, index]));
  for (const edge of edges) {
    const start = positions.get(edge.from), end = positions.get(edge.to);
    if (end !== start + 1 || edge.from.node.no || edge.to.name) railEdges.push({ edge, start, end });
  }
  const laneEnds = [];
  const sharedLanes = new Map();
  for (const route of railEdges.sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (sharedLanes.has(route.end)) {
      route.lane = sharedLanes.get(route.end);
      continue;
    }
    let lane = laneEnds.findIndex(end => end <= route.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = route.end;
    route.lane = lane;
    sharedLanes.set(route.end, lane);
  }
  const width = 360;
  const boxWidth = width - (laneEnds.length ? 48 + 10 * laneEnds.length : 0);
  for (const slot of slots) {
    if (slot.name) nextY += 40;
    slot.narrow = { x: 0, y: nextY, w: boxWidth, h: stepHeight };
    nextY += stepHeight + 32 + (slot.node.no ? 32 + stopHeight : 0);
  }
  const rails = new Map(railEdges.map(route => [route.edge, route.lane]));
  const wires = edges.map(edge => {
    const a = edge.from.narrow, b = edge.to.narrow;
    if (!rails.has(edge)) return { points: [[a.w/2, a.y + a.h],[b.w/2, b.y]] };
    // Separate the entering and leaving ports on a box.
    const y = a.y + a.h * .65, ty = b.y + b.h * .35;
    const x = boxWidth + 38 + rails.get(edge) * 10;
    return { points: [[a.w,y],[x,y],[x,ty],[b.w,ty]], yes: edge.from.node.no && [a.w + 4,y - 12] };
  });
  return { w: width, h: nextY - 24, wires, lanes: laneEnds.length };
}
