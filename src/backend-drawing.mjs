import { penPaths } from './hand-ink.mjs';

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function percent(x, width) { return (x * 100 / width).toFixed(4) + '%'; }

function placement(wide, narrow, group) {
  return [ ['w', wide, group.wide], ['m', narrow, group.narrow] ].map(([prefix, rect, plan]) =>
    `--${prefix}x:${percent(rect.x, plan.w)};--${prefix}y:${rect.y}px;--${prefix}w:${percent(rect.w, plan.w)};--${prefix}h:${rect.h}px`
  ).join(';');
}

function wires(plan, mode, hand) {
  const labels = [];
  const arrows = plan.wires.map(({ points, yes, no }, i) => {
    const end = points.at(-1);
    const prev = points.findLast(p => p[0] !== end[0] || p[1] !== end[1]);
    const direction = prev[0] < end[0] ? 'right' : prev[0] > end[0] ? 'left' : 'down';
    const label = no || yes;
    if (label) labels.push(`<span class="back-answer ${no ? 'no' : 'yes'}" style="left:${percent(label[0], plan.w)};top:${label[1]}px">${no ? 'no' : 'yes'}</span>`);
    if (hand) {
      const path = points.map(([x, y], index) => (index ? 'L' : 'M') + x + ' ' + y).join('');
      const css = no ? 'back-no' : 'back-on';
      const turn = direction === 'down' ? 90 : direction === 'left' ? 180 : 0;
      const position = ` transform="translate(${end.join(' ')}) rotate(${turn})"`;
      return penPaths(path, 'back-' + i, css) + penPaths('M-7 -3.5L0 0L-7 3.5', 'tip-' + i, css, position);
    }
    return `<polyline class="${no ? 'back-no' : 'back-on'}" vector-effect="non-scaling-stroke" points="${points.map(p => p.join(',')).join(' ')}"/>` +
      `<path class="back-tip ${no ? 'back-no' : 'back-on'}" transform="translate(${end.join(' ')}) rotate(${direction === 'down' ? 90 : direction === 'left' ? 180 : 0})" d="M0 0l-7 -3.5v7Z"/>`;
  });
  return `<div class="back-wires back-${mode}" aria-hidden="true"><svg width="100%" height="${plan.h}" viewBox="0 0 ${plan.w} ${plan.h}" preserveAspectRatio="none">${arrows.join('')}</svg>${labels.join('')}</div>`;
}

function nodeAt(slot, group, box) {
  const { node, wide, narrow, name } = slot;
  const item = node.step || node.question || node.end;
  const kind = node.step ? 'step' : node.end ? 'end' : 'question';
  const css = 'shape-box back-card ' + (node.question ? 'shape-question' : 'back-' + kind);
  const label = name ? `<h3 class="back-name" title="${escape(name)}">${escape(name)}</h3>` : '';
  const main = `<div class="back-place" style="${placement(wide, narrow, group)}">${label}${box(item.title, item.description, item.proof, css, undefined, item)}</div>`;
  if (!node.no) return main;
  return main + `<div class="back-place" style="${placement(wide.stop, narrow.stop, group)}">${box(node.no.title, node.no.description, node.no.proof, 'shape-box back-card shape-refusal', undefined, node.no)}</div>`;
}

export function drawBackendGroup(group, box, hand) {
  const cards = group.slots.map(slot => nodeAt(slot, group, box)).join('');
  const style = `--wide-height:${group.wide.h}px;--phone-height:${group.narrow.h}px;--map-width:${group.wide.w * 1.3}px`;
  const mobileRule = hand ? `<style>@container (max-width:${group.handBreakpoint}px) {
    .by-hand .levels-${group.columns} { --phone:block; --desktop:none; height:var(--phone-height); max-width:520px; }
    .by-hand .levels-${group.columns} .back-place { --x:var(--mx); --y:var(--my); --width:var(--mw); --height:var(--mh); }
  }</style>` : '';
  return `${mobileRule}<div class="back-container"><div class="back-map levels-${group.columns}" style="${style}">
    ${wires(group.wide, 'desktop', hand)}${wires(group.narrow, 'phone', hand)}${cards}
  </div></div>`;
}
