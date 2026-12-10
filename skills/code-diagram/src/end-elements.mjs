import { penPaths } from './hand-ink.mjs';

export function escape(value) {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}

export function placement(a,b,wide,phone) {
  function position(r,plan,p) {
    return `--${p}x:${100*r.x/plan.w}%;--${p}y:${8*r.y}px;--${p}w:${100*r.w/plan.w}%;--${p}h:${8*r.h}px`;
  }
  return position(a,wide,'d')+';'+position(b,phone,'m');
}

export function memberships(paths, stopped) {
  return [...paths.map(i => 'end-member-'+(i+1)), stopped && 'end-stopped'].filter(Boolean).join(' ');
}

export function controls(paths) {
  const choices = [['all','Everything'], ...paths.map((p,i) => ['path-'+(i+1),p.name]), ['stops','Where it stops']];
  return '<div class="end-filter" role="group" aria-label="Highlight a path">'+choices.map(([id,title]) =>
    `<label><input id="end-${id}" type="radio" name="end-view" ${id === 'all' ? 'checked' : ''}><span>${escape(title)}</span></label>`
  ).join('')+'</div>';
}

// Read the entrances to a shared step before its outcomes, keeping the
// declared order of sibling steps and reading a question's yes before its no.
function orderedSteps(graph) {
  const incoming = new Map(graph.nodes.map(({ id }) => [id, 0]));
  const outgoing = new Map(graph.nodes.map(({ id }) => [id, []]));
  for (const edge of graph.edges) {
    incoming.set(edge.to, incoming.get(edge.to) + 1);
    outgoing.get(edge.from).push(edge);
  }
  for (const edges of outgoing.values()) edges.sort((a, b) => Number(a.kind === 'no') - Number(b.kind === 'no'));
  const ready = graph.nodes.map(node => node.id).filter(id => !incoming.get(id));
  const steps = [];
  for (const id of ready) {
    const edges = outgoing.get(id);
    steps.push(...edges);
    outgoing.delete(id);
    for (const { to } of edges) {
      incoming.set(to, incoming.get(to) - 1);
      if (!incoming.get(to)) ready.push(to);
    }
  }
  // Paths can revisit the same screen across journeys; include that cycle once.
  return steps.concat(...outgoing.values());
}

// One reading order for both drawings. Refer to the existing panel headings:
// they already carry the same public titles as the boxes.
export function branchList(graph, original) {
  const { board } = graph;
  const relations = { opens: 'opens screen', go: 'goes to', yes: 'If yes, go to', no: 'If no, stop at',
    write: 'writes to', 'yes-write': 'If yes, write to' };
  const branches = [
    ...(board?.entries ?? []).map(edge => ({ ...edge, kind: 'opens' })),
    ...(board?.starts ?? []).map(edge => ({ ...edge, kind: 'go' })),
    ...orderedSteps(graph),
  ];
  const heading = ref => 'name-' + original(ref).number;
  const items = branches.map(({ from, kind, to }) => {
    const relation = board?.saved.includes(to) ? (kind === 'yes' ? 'yes-write' : 'write') : kind;
    return `<li><span role="img" aria-labelledby="${heading(from)} end-relation-${relation} ${heading(to)}"></span></li>`;
  });
  const labels = Object.entries(relations).map(([kind, words]) =>
    `<span class="end-relation" id="end-relation-${kind}">${words}</span>`);
  return labels.join('') + '<ul class="end-branches" role="list" aria-label="Connections">' + items.join('') + '</ul>';
}

// Leave a short gap in the lower wire and a visible hump on the upper one.
// Drawing the gaps into the paths also preserves them when a path is faded.
function wirePath(wire, underneath) {
  let result = `M${wire.points[0].map(n => n*8).join(' ')}`;
  for (let i=1; i<wire.points.length; i++) {
    const [x,y] = wire.points[i-1], [tx,ty] = wire.points[i];
    const dx = Math.sign(tx-x), dy = Math.sign(ty-y);
    const axis = dx ? 1 : 2;
    const marks = [...wire.crossings.filter(c => c.axis === axis).map(c => ({...c,over:true})),
      ...underneath.filter(c => c.axis !== axis)].filter(c =>
      (dx ? c.y === y : c.x === x) && (c.x-x)*dx+(c.y-y)*dy > 0 && (tx-c.x)*dx+(ty-c.y)*dy > 0
    ).sort((a,b) => (a.x-b.x)*dx + (a.y-b.y)*dy);
    for (const mark of marks) {
      const mx = mark.x*8, my = mark.y*8;
      result += `L${mx-dx*3} ${my-dy*3}`;
      result += mark.over ? `Q${mx+(dy ? 5 : 0)} ${my-(dx ? 5 : 0)} ` : 'M';
      result += `${mx+dx*3} ${my+dy*3}`;
    }
    result += `L${tx*8} ${ty*8}`;
  }
  return result;
}

export function wires(plan,mode,hand) {
  const elements = plan.wires.map((wire,i) => {
    const [x,y] = wire.points.at(-1), [px,py] = wire.points.at(-2);
    const angle = Math.atan2(y-py,x-px)*180/Math.PI;
    const line = wirePath(wire, plan.wires.slice(i+1).flatMap(other => other.crossings));
    const source = wire.proof;
    const proof = source ? ` data-file="${escape(source.file)}" data-start-line="${source.startLine}" data-end-line="${source.endLine}"` : '';
    const label = wire.label ? `<text x="${wire.label.x*8}" y="${wire.label.y*8}">${wire.kind}</text>` : '';
    const tipPosition = ` transform="translate(${x*8} ${y*8}) rotate(${angle})"`;
    const drawing = hand
      ? penPaths(line, 'end-' + i, 'end-line') + penPaths('M-7 -3.5L0 0L-7 3.5', 'tip-' + i, 'end-tip', tipPosition)
      : `<path class="end-line" d="${line}" vector-effect="non-scaling-stroke"/><path class="end-tip" d="M0 0l-7 -3.5v7z"${tipPosition}/>`;
    return `<g class="end-wire end-${wire.kind}${wire.writes ? ' end-write' : ''} ${memberships(wire.paths,wire.kind === 'no')}" data-from="${escape(wire.sourceRef ?? wire.from)}" data-to="${escape(wire.to)}"${proof}>
      ${drawing}${label}</g>`;
  });
  return `<svg class="end-wires end-${mode}" aria-hidden="true" viewBox="0 0 ${plan.w*8} ${plan.h*8}" preserveAspectRatio="none">${elements.join('')}</svg>`;
}

