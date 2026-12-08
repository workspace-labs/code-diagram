// A graph link can be as narrow as a single "1". Reserve nearby blank space
// for its badge and for badges on the fixed-size nodes, using the layout's
// existing coordinates (1000 units across, pixels down).
const figurePattern = /<div class="gb-figure" style="height:(\d+)px">/gu;
const itemPattern = /<(?:h4|div) class="(?:gb-col-name board-label|gb-slot|gb-mark [^"]+)" style="left:([\d.]+)%;top:([\d.]+)px;width:([\d.]+)%;height:([\d.]+)px">/gu;
const anchorPattern = /<a ([^>]+)>([\s\S]*?)<\/a>/gu;
const gap = 3;

function intersects(candidate, occupied) {
  return candidate.x < occupied.x + occupied.width + gap &&
    occupied.x < candidate.x + candidate.width + gap &&
    candidate.y < occupied.y + occupied.height + gap &&
    occupied.y < candidate.y + candidate.height + gap;
}

function placeBadge(target, width, occupied, graphHeight) {
  const height = 16;
  const centredX = target.x + (target.width - width) / 2;
  const centredY = target.y + (target.height - height) / 2;
  // In any free rectangle the nearest point is on its boundary or at the
  // target itself. A full graph can always make more space below its map.
  const horizontal = new Set([0, 1000 - width, centredX]);
  const vertical = new Set([0, graphHeight + gap, centredY]);
  for (const box of occupied) {
    horizontal.add(box.x - width - gap);
    horizontal.add(box.x + box.width + gap);
    vertical.add(box.y - height - gap);
    vertical.add(box.y + box.height + gap);
  }
  let best;
  let bestDistance = Infinity;
  for (const x of horizontal) {
    if (x < 0 || x + width > 1000) continue;
    for (const y of vertical) {
      if (y < 0) continue;
      const distance = (x - centredX) ** 2 + (y - centredY) ** 2;
      if (distance >= bestDistance) continue;
      const candidate = { x, y, width, height };
      if (occupied.some(box => intersects(candidate, box))) continue;
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

// Figures in the tool's generated markup contain nested divs but no figures.
function figureContents(html, start) {
  const tags = /<div\b|<\/div>/gu;
  tags.lastIndex = start;
  let depth = 1;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[0] === '<div' ? 1 : -1;
    if (!depth) return html.slice(start, tag.index);
  }
  return '';
}

function graphRules(fragment, graphHeight) {
  const items = [...fragment.matchAll(itemPattern)];
  const occupied = [];
  const labels = [];
  for (const [index, item] of items.entries()) {
    const [, x, y, width, height] = item;
    const box = { x:Number(x) * 10, y:Number(y), width:Number(width) * 10, height:Number(height) };
    occupied.push(box);
    const contents = fragment.slice(item.index + item[0].length, items[index + 1]?.index);
    for (const [, attrs, body] of contents.matchAll(anchorPattern)) {
      const tag = body.match(/<small class="board-tag changed-tag">([^<]+)<\/small>/u);
      const id = attrs.match(/\bid="((?:copy-)?card-[\d-]+)"/u)?.[1];
      if (tag && id) labels.push({ box, id, text:tag[1] });
    }
  }
  const rules = [];
  let extraHeight = 0;
  for (const { box, id, text } of labels) {
    // The canvas has an 880px minimum. These widths include tag padding for
    // either typeface at that minimum, so wider canvases remain clear too.
    const badge = placeBadge(box, text === 'changed' ? 60 : 140, occupied, graphHeight);
    occupied.push(badge);
    const left = 100 * (badge.x - box.x) / box.width;
    const top = badge.y - box.y;
    rules.push('.gb-figure #' + id + ' .changed-tag{position:absolute;left:' + left.toFixed(3) +
      '%;top:' + top.toFixed(2) + 'px;bottom:auto;right:auto;width:max-content;max-width:none;white-space:nowrap}');
    extraHeight = Math.max(extraHeight, badge.y + badge.height - graphHeight);
  }
  if (extraHeight > 0) {
    rules.push('.gb-figure:has(#' + labels[0].id + '){margin-bottom:' + Math.ceil(extraHeight + gap) + 'px}');
  }
  return rules;
}

export function graphBadgeStyles(html) {
  const rules = [];
  for (const match of html.matchAll(figurePattern)) {
    const fragment = figureContents(html, match.index + match[0].length);
    rules.push(...graphRules(fragment, Number(match[1])));
  }
  return rules.join('\n');
}
