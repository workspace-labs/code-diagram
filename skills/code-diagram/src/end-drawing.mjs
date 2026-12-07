import { escape, placement, memberships, controls, wires } from './end-elements.mjs';
import { checkMark } from './check-drawing.mjs';
import { bandNames, endLayouts } from './end-layout.mjs';

function key(graph) {
  const types = new Set(graph.nodes.map(n => n.kind));
  const entries = [['step','step'],['check','check'],['data','data'],['stop','stops here']]
    .filter(([kind]) => types.has(kind));
  if (graph.edges.some(e => e.kind !== 'no')) entries.push(['on','goes on']);
  if (graph.edges.some(e => e.kind === 'no')) entries.push(['no','a check said no']);
  return '<ul class="end-key" aria-label="Diagram key">'+entries.map(([kind,label]) =>
    `<li><i aria-hidden="true" class="mark-${kind}"></i>${label}</li>`).join('')+'</ul>';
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
