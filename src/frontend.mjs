import { frontendGroups } from './frontend-layout.mjs';

export function prepareFrontend(input, { fields, text, rows, proof, unique, problems }) {
  const data = fields(input, ['screens', 'arrows', 'shared', 'pages'], 'Frontend');
  const ids = new Map();
  function card(input, label) {
    return { title: text(input.title, label + ' title'), description: text(input.description, label + ' description'),
      proof: proof(input.proof, label) };
  }
  const screens = rows(data.screens, 1, 64, 'Frontend screens').map((item, i) => {
    const label = 'Screen ' + (i + 1);
    const value = fields(item, ['id', 'title', 'description', 'proof'], label);
    const id = 'screen-' + (i + 1);
    if (typeof value.id !== 'string' || !value.id.trim() || ids.has(value.id)) {
      problems.push(label + ': give the screen its own nonempty text id.');
    }
    ids.set(value.id, id);
    return { id, ...card(value, label) };
  });
  const arrows = rows(data.arrows, 0, 96, 'Screen arrows').map((item, i) => {
    const label = 'Screen arrow ' + (i + 1);
    const arrow = fields(item, ['from', 'to', 'label', 'proof'], label);
    const from = ids.get(arrow.from);
    const to = ids.get(arrow.to);
    if (!from || !to) problems.push(label + ': both ends must name a screen in the list.');
    else if (from === to) problems.push(label + ': a screen cannot open itself in this drawing.');
    const result = { from, to, proof: proof(arrow.proof, label) };
    if (Object.hasOwn(arrow, 'label')) result.label = text(arrow.label, label + ' words');
    return result;
  });
  unique(arrows.map(a => JSON.stringify([a.from, a.to])), 'A screen arrow in the same direction');
  const shared = rows(data.shared, 0, 64, 'Shared pieces').map((item, i) => {
    const label = 'Shared piece ' + (i + 1);
    return card(fields(item, ['title', 'description', 'proof'], label), label);
  });
  const pages = rows(data.pages, 0, 96, 'Frontend page lines').map((item, i) => {
    const label = 'Frontend page line ' + (i + 1);
    const value = fields(item, ['address', 'title', 'description', 'proof'], label);
    return { address: text(value.address, label + ' address'), ...card(value, label) };
  });
  const result = { screens, arrows, shared, pages };
  if (!problems.length && frontendGroups(result).some(g => g.lanes > 4)) {
    problems.push('Too many screen arrows need separate lanes in the same space. Draw a smaller group of connections so each arrow stays easy to follow.');
  }
  return result;
}

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function location(wide, narrow) {
  return `style="--wide-row:${wide.rows?.join('/') ?? wide.row};--wide-column:${wide.column};--narrow-row:${narrow.rows?.join('/') ?? narrow.row};--narrow-column:${narrow.column}"`;
}

function wires(plan, size) {
  const lines = plan.lines.map(line => {
    const direction = line.upright ? 'fe-vertical' : 'fe-horizontal';
    const tip = line.head ? ' fe-tip-' + line.head : '';
    const start = line.start ? ' fe-start-' + line.start : '';
    const destination = line.to ? ` data-to="${line.to}"` : '';
    return `<i aria-hidden="true" class="fe-wire fe-${size} ${direction}${tip}${start}" data-from="${line.from}"${destination} style="grid-row:${line.row};grid-column:${line.column}"></i>`;
  }).join('');
  const crossings = plan.crossings.map(p => `<i aria-hidden="true" class="fe-crossing fe-${size}" style="grid-row:${p.row};grid-column:${p.column}"></i>`).join('');
  return lines + crossings;
}

function screenGraph(data, box) {
  const screens = new Map(data.screens.map(s => [s.id, s]));
  const card = id => {
    const s = screens.get(id);
    return box(s.title, s.description, s.proof, 'shape-box fe-screen', undefined, s);
  };
  return frontendGroups(data).map(group => {
    if (group.isolated) return `<div class="fe-cards">${group.isolated.map(card).join('')}</div>`;
    const { wide, narrow } = group;
    const content = [];
    for (const id of group.order) {
      content.push(`<div class="fe-slot" data-screen="${id}" ${location(wide.nodes.get(id), narrow.nodes.get(id))}>${card(id)}</div>`);
      for (const arrow of group.edges.filter(a => a.from === id)) {
        const description = screens.get(id).title + ' → ' + screens.get(arrow.to).title;
        const title = arrow.label || 'Opens';
        const words = `<span class="fe-arrow-words">${escape(title)}</span><span class="fe-info" aria-hidden="true">i</span><span class="fe-sr"> — ${escape(description)}, source lines</span>`;
        content.push(`<div class="fe-mark" data-from="${id}" data-to="${arrow.to}" ${location(wide.marks.get(arrow), narrow.marks.get(arrow))}>${box(title, description, arrow.proof, 'fe-arrow-proof', words)}</div>`);
      }
    }
    const laneWidths = plan => '16px '.repeat(plan.lanes);
    const styles = `--wide-rows:${wide.tracks};--narrow-rows:${narrow.tracks};--wide-cols:minmax(0,1fr) minmax(88px,.4fr) ${laneWidths(wide)}minmax(88px,.4fr) minmax(0,1fr);--narrow-cols:minmax(0,1fr) clamp(110px,34%,144px) ${laneWidths(narrow)}4px`;
    return `<div class="fe-map" style="${styles}">${wires(wide, 'wide')}${wires(narrow, 'narrow')}${content.join('')}</div>`;
  }).join('');
}

export function renderFrontend(data, box) {
  const shared = data.shared.map(s => box(s.title, s.description, s.proof, 'shape-box fe-shared')).join('');
  const pages = data.pages.map(p => {
    const words = [p.address, p.title, p.description].map(value => `<span>${escape(value)}</span>`).join('');
    return box(p.title, p.address + ' — ' + p.description, p.proof, 'fe-page', words);
  }).join('');
  return `<div class="fe-bands">
    <section class="fe-band"><h3>The screens, and which opens which</h3>${screenGraph(data, box)}</section>
    <section class="fe-band"><h3>Shared pieces</h3>${shared ? '<div class="fe-cards">' + shared + '</div>' : '<p class="fe-empty">No shared pieces listed.</p>'}</section>
    <section class="fe-band"><h3>The pages</h3>${pages ? '<div class="fe-pages">' + pages + '</div>' : '<p class="fe-empty">No page addresses listed.</p>'}</section>
  </div>`;
}
