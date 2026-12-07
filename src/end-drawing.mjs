import { penPaths } from './hand-ink.mjs';
import { checkMark } from './check-drawing.mjs';
import { bandNames, endLayouts } from './end-layout.mjs';

function escape(value) {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}

function placement(a,b,wide,phone) {
  function position(r,plan,p) {
    return `--${p}x:${100*r.x/plan.w}%;--${p}y:${8*r.y}px;--${p}w:${100*r.w/plan.w}%;--${p}h:${8*r.h}px`;
  }
  return position(a,wide,'d')+';'+position(b,phone,'m');
}

function memberships(paths, stopped) {
  return [...paths.map(i => 'end-member-'+(i+1)), stopped && 'end-stopped'].filter(Boolean).join(' ');
}

function controls(paths) {
  const choices = [['all','Everything'], ...paths.map((p,i) => ['path-'+(i+1),p.name]), ['stops','Where it stops']];
  return '<div class="end-filter" role="group" aria-label="Highlight a path">'+choices.map(([id,title]) =>
    `<label><input id="end-${id}" type="radio" name="end-view" ${id === 'all' ? 'checked' : ''}><span>${escape(title)}</span></label>`
  ).join('')+'</div>';
}

function key(graph) {
  const types = new Set(graph.nodes.map(n => n.kind));
  const entries = [['step','step'],['check','check'],['data','data'],['stop','stops here']]
    .filter(([kind]) => types.has(kind));
  if (graph.edges.some(e => e.kind !== 'no')) entries.push(['on','goes on']);
  if (graph.edges.some(e => e.kind === 'no')) entries.push(['no','a check said no']);
  return '<ul class="end-key" aria-label="Diagram key">'+entries.map(([kind,label]) =>
    `<li><i aria-hidden="true" class="mark-${kind}"></i>${label}</li>`).join('')+'</ul>';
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

function wires(plan,mode,hand) {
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
    return `<g class="end-wire end-${wire.kind} ${memberships(wire.paths,wire.kind === 'no')}" data-from="${escape(wire.from)}" data-to="${escape(wire.to)}"${proof}>
      ${drawing}${label}</g>`;
  });
  return `<svg class="end-wires end-${mode}" aria-hidden="true" viewBox="0 0 ${plan.w*8} ${plan.h*8}" preserveAspectRatio="none">${elements.join('')}</svg>`;
}

function selectionRules(graph) {
  const filters = [...graph.paths.map((_,i) => ['path-'+(i+1),'end-member-'+(i+1)]), ['stops','end-stopped']];
  return filters.map(([id,member]) => {
    const selector = `.end-page:has(#end-${id}:checked)`;
    return `${selector} .end-card:not(.${member}) { opacity:var(--faded-card-opacity); --caption:var(--quiet); --step:var(--quiet); }
${selector} .end-wire:not(.${member}) { opacity:.96; }
${selector} .end-wire:not(.${member}) :is(.end-line,.end-tip) { opacity:.58; }
${selector} .end-wire.end-no:not(.${member}) :is(.end-line,.end-tip) { opacity:1; }
${selector} .end-card:not(.${member}):focus-visible { opacity:1; }
${selector} .end-wire:not(.${member}) text { fill:var(--quiet); }
${selector} .end-card.${member} { --edge:var(--route); }`;
  }).join('\n');
}

export function renderEnd(graph,original,hand) {
  const { wide,phone } = endLayouts(graph, hand ? original : undefined);
  const bands = wide.bands.map((band,i) => {
    const mobile = phone.bands[i];
    const pos = placement(band,mobile,wide,phone);
    const heading = placement({...band.heading,x:3,y:1},{...mobile.heading,x:3,y:1},band,mobile);
    return `<div class="end-band end-position" data-band="${band.band}" style="${pos}"><h3 class="end-position" style="${heading}">${bandNames[band.band]}</h3></div>`;
  });
  const cards = graph.nodes.map(node => {
    const { title,description,panelId,checked } = original(node.id);
    const pos = placement(wide.cards.get(node.id),phone.cards.get(node.id),wide,phone);
    const stopped = node.kind === 'stop' || graph.edges.some(e => e.from === node.id && e.kind === 'no');
    return `<a href="#end-${escape(panelId)}" id="end-${escape(panelId.replace('panel-', 'card-'))}" data-ref="${escape(node.id)}" class="end-card end-position end-${node.kind} ${memberships(node.paths,stopped)}" style="${pos}">
      <span class="end-title">${escape(title)}</span><span class="end-caption">${escape(description || title)}</span>${checkMark(checked)}</a>`;
  });
  const breakpoint = Math.ceil(wide.w * (hand ? 9.5 : 8 * .84));
  return `<style>${selectionRules(graph)}
@container end-chart (max-width:${breakpoint}px) {
  .end-map { height:var(--phone-height); max-width:496px; }
  .end-position { left:var(--mx); top:var(--my); width:var(--mw); height:var(--mh); }
  .end-map .end-wide {display:none} .end-map .end-phone {display:block}
}</style>
  <div class="end-tools">${controls(graph.paths)}${key(graph)}</div>
  <div class="end-chart"><div class="end-map" style="--wide-height:${wide.h*8}px;--phone-height:${phone.h*8}px;--max-map:${wide.w*11}px">
    ${bands.join('')}${wires(wide,'wide',hand)}${wires(phone,'phone',hand)}${cards.join('')}
  </div></div>`;
}
